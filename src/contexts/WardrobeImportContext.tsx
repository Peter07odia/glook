import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';

import {
  WardrobeImportQueue,
  type WardrobeImportBatchSummary,
  type WardrobeImportEntry,
  type WardrobeImportSource,
} from '../features/wardrobe/wardrobeImportQueue';
import { wardrobeImportService } from '../services/wardrobeImportService';
import { useAuth } from './AuthContext';

export interface WardrobeImportContextValue {
  entries: WardrobeImportEntry[];
  batchSummaries: WardrobeImportBatchSummary[];
  activeCount: number;
  persistenceRevision: number;
  enqueue: (assets: ImagePickerAsset[], source: WardrobeImportSource) => string;
  retry: (importId: string) => void;
  dismiss: (importId: string) => void;
  dismissBatchSummary: (batchId: string) => void;
}

const WardrobeImportContext = createContext<WardrobeImportContextValue | null>(null);

export function WardrobeImportProvider({
  children,
  queue: providedQueue,
}: {
  children: ReactNode;
  queue?: WardrobeImportQueue;
}) {
  const { user } = useAuth();
  const queueRef = useRef<WardrobeImportQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = providedQueue || new WardrobeImportQueue(
      (entry, onStage) => wardrobeImportService.importAsset(entry, onStage),
      2,
    );
  }
  const queue = queueRef.current;
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const previousUserId = useRef<string | null>(user?.id || null);

  useEffect(() => {
    const nextUserId = user?.id || null;
    if (previousUserId.current !== nextUserId) {
      queue.reset();
      previousUserId.current = nextUserId;
    }
  }, [queue, user?.id]);

  const value = useMemo<WardrobeImportContextValue>(() => ({
    ...snapshot,
    enqueue: (assets, source) => queue.enqueue(assets, source),
    retry: importId => queue.retry(importId),
    dismiss: importId => queue.dismiss(importId),
    dismissBatchSummary: batchId => queue.dismissBatchSummary(batchId),
  }), [queue, snapshot]);

  return (
    <WardrobeImportContext.Provider value={value}>
      {children}
    </WardrobeImportContext.Provider>
  );
}

export const useWardrobeImport = (): WardrobeImportContextValue => {
  const context = useContext(WardrobeImportContext);
  if (!context) {
    throw new Error('useWardrobeImport must be used within WardrobeImportProvider');
  }
  return context;
};
