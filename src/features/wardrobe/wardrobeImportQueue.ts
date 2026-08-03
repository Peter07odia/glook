import type { ImagePickerAsset } from 'expo-image-picker';

export type WardrobeImportSource = 'camera' | 'library' | 'bulk';
export type WardrobeImportStatus = 'queued' | 'uploading' | 'saving' | 'identifying' | 'completed' | 'failed';
export type WardrobeImportStage = Extract<WardrobeImportStatus, 'uploading' | 'saving' | 'identifying'>;

export interface WardrobeImportEntry {
  importId: string;
  batchId: string;
  source: WardrobeImportSource;
  asset: ImagePickerAsset;
  status: WardrobeImportStatus;
  itemId?: string;
  errorMessage?: string;
}

export interface WardrobeImportResult {
  itemId: string;
}

export interface WardrobeImportBatchSummary {
  batchId: string;
  total: number;
  completed: number;
  failed: number;
  active: number;
  settled: boolean;
  dismissed: boolean;
}

export interface WardrobeImportSnapshot {
  entries: WardrobeImportEntry[];
  batchSummaries: WardrobeImportBatchSummary[];
  activeCount: number;
  persistenceRevision: number;
}

export type WardrobeImporter = (
  entry: WardrobeImportEntry,
  onStage: (stage: WardrobeImportStage) => void,
) => Promise<WardrobeImportResult>;

type Listener = () => void;

interface BatchRecord {
  batchId: string;
  total: number;
  completedIds: Set<string>;
  failedIds: Set<string>;
  dismissed: boolean;
}

const createId = (prefix: string): string => (
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
);

export class WardrobeImportQueue {
  private readonly importer: WardrobeImporter;
  private readonly concurrency: number;
  private readonly listeners = new Set<Listener>();
  private readonly batches = new Map<string, BatchRecord>();
  private entries: WardrobeImportEntry[] = [];
  private activeCount = 0;
  private persistenceRevision = 0;
  private generation = 0;
  private snapshot: WardrobeImportSnapshot;

  constructor(importer: WardrobeImporter, concurrency = 2) {
    this.importer = importer;
    this.concurrency = Math.max(1, concurrency);
    this.snapshot = this.buildSnapshot();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): WardrobeImportSnapshot => this.snapshot;

  enqueue(assets: ImagePickerAsset[], source: WardrobeImportSource): string {
    if (assets.length === 0) {
      throw new Error('Select at least one photo');
    }
    if (assets.length > 10) {
      throw new Error('You can add up to 10 photos at once');
    }

    const batchId = createId('wardrobe-batch');
    const nextEntries = assets.map((asset, index): WardrobeImportEntry => ({
      importId: `${createId('wardrobe-import')}-${index}`,
      batchId,
      source,
      asset,
      status: 'queued',
    }));

    this.batches.set(batchId, {
      batchId,
      total: nextEntries.length,
      completedIds: new Set(),
      failedIds: new Set(),
      dismissed: false,
    });
    this.entries = [...this.entries, ...nextEntries];
    this.emit();
    this.pump();
    return batchId;
  }

  retry(importId: string): void {
    const entry = this.entries.find(candidate => candidate.importId === importId);
    if (!entry || entry.status !== 'failed') return;

    const batch = this.batches.get(entry.batchId);
    batch?.failedIds.delete(importId);
    if (batch) batch.dismissed = false;
    this.replaceEntry(importId, {
      ...entry,
      status: 'queued',
      errorMessage: undefined,
    });
    this.emit();
    this.pump();
  }

  dismiss(importId: string): void {
    const entry = this.entries.find(candidate => candidate.importId === importId);
    if (!entry || entry.status === 'uploading' || entry.status === 'saving' || entry.status === 'identifying') return;
    this.entries = this.entries.filter(candidate => candidate.importId !== importId);
    this.emit();
  }

  dismissBatchSummary(batchId: string): void {
    const batch = this.batches.get(batchId);
    if (!batch) return;
    batch.dismissed = true;
    this.entries = this.entries.filter(entry => (
      entry.batchId !== batchId || entry.status !== 'completed'
    ));
    this.emit();
  }

  reset(): void {
    this.generation += 1;
    this.entries = [];
    this.batches.clear();
    this.activeCount = 0;
    this.persistenceRevision = 0;
    this.emit();
  }

  private pump(): void {
    while (this.activeCount < this.concurrency) {
      const entry = this.entries.find(candidate => candidate.status === 'queued');
      if (!entry) return;
      this.start(entry);
    }
  }

  private start(entry: WardrobeImportEntry): void {
    const runGeneration = this.generation;
    this.activeCount += 1;
    this.replaceEntry(entry.importId, { ...entry, status: 'uploading', errorMessage: undefined });
    this.emit();

    void this.importer(entry, stage => {
      if (runGeneration !== this.generation) return;
      const current = this.entries.find(candidate => candidate.importId === entry.importId);
      if (!current || current.status === 'completed' || current.status === 'failed') return;
      this.replaceEntry(entry.importId, { ...current, status: stage });
      this.emit();
    }).then(result => {
      if (runGeneration !== this.generation) return;
      const current = this.entries.find(candidate => candidate.importId === entry.importId);
      if (!current) return;
      this.replaceEntry(entry.importId, {
        ...current,
        status: 'completed',
        itemId: result.itemId,
        errorMessage: undefined,
      });
      this.batches.get(entry.batchId)?.completedIds.add(entry.importId);
      this.batches.get(entry.batchId)?.failedIds.delete(entry.importId);
      this.persistenceRevision += 1;
    }).catch(error => {
      if (runGeneration !== this.generation) return;
      const current = this.entries.find(candidate => candidate.importId === entry.importId);
      if (!current) return;
      this.replaceEntry(entry.importId, {
        ...current,
        status: 'failed',
        errorMessage: error instanceof Error ? error.message : 'Unable to add this item.',
      });
      this.batches.get(entry.batchId)?.failedIds.add(entry.importId);
      this.batches.get(entry.batchId)?.completedIds.delete(entry.importId);
    }).finally(() => {
      if (runGeneration !== this.generation) return;
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.emit();
      this.pump();
    });
  }

  private replaceEntry(importId: string, replacement: WardrobeImportEntry): void {
    this.entries = this.entries.map(entry => entry.importId === importId ? replacement : entry);
  }

  private buildSnapshot(): WardrobeImportSnapshot {
    const batchSummaries = [...this.batches.values()].map(batch => {
      const entries = this.entries.filter(entry => entry.batchId === batch.batchId);
      const completed = batch.completedIds.size;
      const failed = batch.failedIds.size;
      const active = entries.filter(entry => (
        entry.status === 'queued'
        || entry.status === 'uploading'
        || entry.status === 'saving'
        || entry.status === 'identifying'
      )).length;
      return {
        batchId: batch.batchId,
        total: batch.total,
        completed,
        failed,
        active,
        settled: completed + failed === batch.total,
        dismissed: batch.dismissed,
      };
    });

    return {
      entries: this.entries.map(entry => ({ ...entry })),
      batchSummaries,
      activeCount: this.activeCount,
      persistenceRevision: this.persistenceRevision,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach(listener => listener());
  }
}
