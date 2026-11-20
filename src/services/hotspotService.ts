/**
 * hotspotService
 *
 * Returns garment hotspots (bbox + label + shop-similar description) for an
 * outfit image. Three-layer cache:
 *
 *   1. AsyncStorage (per-device, hot path, no network)
 *   2. image_hotspots Supabase table (global, shared across all users)
 *   3. garment-detection Edge Function (Gemini Vision, last resort)
 *
 * The Edge Function itself also reads/writes the Supabase table, so a miss
 * at layer 2 followed by an Edge Function call populates layer 2 for every
 * future viewer. Layer 1 is just a latency optimization for repeat scrolls
 * on the same device.
 *
 * Designed to be called in the background AFTER feed images render — never
 * block the UI on detection.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { filterSelectableHotspots } from './hotspotCapabilities';
import {
  CURRENT_DETECTOR_VERSION,
  isReusableDetectionVersion,
  normalizeHotspots,
  type Hotspot,
  type HotspotDetectionSource,
} from './hotspotModel';
import { buildGarmentDetectionRequest } from '../../shared/garmentDetectionRequest';

export type { Hotspot, HotspotBbox, HotspotKind, HotspotDetectionSource } from './hotspotModel';

interface DetectionRecord {
  imageUrl: string;
  hotspots: Hotspot[];
  fromCache: boolean;
  detectorVersion?: number;
  retryable?: boolean;
  error?: string;
}

const DETECTION_BATCH_SIZE = 4;
const MAX_CONCURRENT_DETECTION_BATCHES = 2;

const LOCAL_CACHE_PREFIX = `hotspots_v${CURRENT_DETECTOR_VERSION}_`;
const LOCAL_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface LocalCacheEntry {
  ts: number;
  detectorVersion: number;
  hotspots: Hotspot[];
  complete: true;
}

/**
 * FNV-1a 32-bit hash → hex. Used only for AsyncStorage keys (the canonical
 * cache key in Supabase is SHA-256, computed server-side). We deliberately
 * skip a crypto-grade hash on-device to avoid pulling in a crypto polyfill.
 */
function fastHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function localCacheKey(imageUrl: string): string {
  return `${LOCAL_CACHE_PREFIX}${fastHashHex(imageUrl)}`;
}

async function readLocal(imageUrl: string): Promise<Hotspot[] | null> {
  try {
    const raw = await AsyncStorage.getItem(localCacheKey(imageUrl));
    if (!raw) return null;
    const entry = JSON.parse(raw) as LocalCacheEntry;
    // Older envelopes could contain transient failures disguised as empty results.
    if (!entry.complete) return null;
    if (Date.now() - entry.ts > LOCAL_CACHE_TTL_MS) return null;
    if (!isReusableDetectionVersion(entry.detectorVersion)) return null;
    return normalizeHotspots(entry.hotspots, entry.detectorVersion);
  } catch {
    return null;
  }
}

async function writeLocal(
  imageUrl: string,
  hotspots: Hotspot[],
  detectorVersion = CURRENT_DETECTOR_VERSION,
): Promise<void> {
  try {
    const entry: LocalCacheEntry = {
      ts: Date.now(),
      detectorVersion,
      hotspots,
      complete: true,
    };
    await AsyncStorage.setItem(localCacheKey(imageUrl), JSON.stringify(entry));
  } catch (err) {
    console.warn('hotspotService: local cache write failed', err);
  }
}

/**
 * The Supabase table read. Uses the URL itself in a `.eq` against an
 * indexed hash column on the server. Cheaper than invoking the Edge
 * Function for known images.
 */
async function readRemoteTable(imageUrls: string[]): Promise<Map<string, Hotspot[]>> {
  if (!imageUrls.length) return new Map();
  try {
    const { data, error } = await supabase
      .from('image_hotspots')
      .select('image_url, hotspots, detector_version')
      .in('image_url', imageUrls);
    if (error) {
      console.warn('hotspotService: table read failed', error.message);
      return new Map();
    }
    const map = new Map<string, Hotspot[]>();
    for (const row of (data ?? []) as unknown as Array<{ image_url: string; hotspots: Hotspot[]; detector_version?: number | null }>) {
      if (isReusableDetectionVersion(row.detector_version)) {
        map.set(row.image_url, normalizeHotspots(row.hotspots ?? [], row.detector_version));
      }
    }
    return map;
  } catch (err) {
    console.warn('hotspotService: table read threw', err);
    return new Map();
  }
}

/** Invoke garment-detection Edge Function for the given URLs (cache miss path). */
async function invokeDetection(sources: HotspotDetectionSource[]): Promise<DetectionRecord[]> {
  if (!sources.length) return [];
  try {
    const { data, error } = await supabase.functions.invoke('garment-detection', {
      body: buildGarmentDetectionRequest(sources),
    });
    if (error) {
      console.warn('hotspotService: edge fn error', error.message);
      return [];
    }
    if (!data?.success) {
      console.warn('hotspotService: edge fn unsuccessful', data?.error);
      return [];
    }
    return ((data.results as DetectionRecord[]) ?? []).map((record) => ({
      ...record,
      hotspots: normalizeHotspots(record.hotspots ?? [], record.detectorVersion ?? CURRENT_DETECTOR_VERSION),
      detectorVersion: record.detectorVersion ?? CURRENT_DETECTOR_VERSION,
    }));
  } catch (err) {
    console.warn('hotspotService: edge fn threw', err);
    return [];
  }
}

class HotspotService {
  private inFlight = new Map<string, Promise<DetectionRecord | undefined>>();
  private detectionQueue: Array<() => Promise<void>> = [];
  private activeDetections = 0;

  private pumpDetectionQueue(): void {
    while (this.activeDetections < MAX_CONCURRENT_DETECTION_BATCHES && this.detectionQueue.length) {
      const task = this.detectionQueue.shift()!;
      this.activeDetections++;
      const done = () => {
        this.activeDetections--;
        this.pumpDetectionQueue();
      };
      void task().then(done, done);
    }
  }

  /** Share overlapping requests and bound AI work across every caller. */
  private async detectMissing(sources: HotspotDetectionSource[]): Promise<DetectionRecord[]> {
    const pending: Array<{
      source: HotspotDetectionSource;
      resolve: (record: DetectionRecord | undefined) => void;
    }> = [];
    const promises = sources.map((source) => {
      const existing = this.inFlight.get(source.imageUrl);
      if (existing) return existing;
      const promise = new Promise<DetectionRecord | undefined>((resolve) => {
        pending.push({ source, resolve });
      });
      this.inFlight.set(source.imageUrl, promise);
      return promise;
    });
    for (let offset = 0; offset < pending.length; offset += DETECTION_BATCH_SIZE) {
      const batch = pending.slice(offset, offset + DETECTION_BATCH_SIZE);
      this.detectionQueue.push(async () => {
        let records: DetectionRecord[] = [];
        try {
          records = await invokeDetection(batch.map(({ source }) => source));
        } finally {
          for (const { source, resolve } of batch) {
            this.inFlight.delete(source.imageUrl);
            resolve(records.find((record) => record.imageUrl === source.imageUrl));
          }
        }
      });
    }
    this.pumpDetectionQueue();
    const results = await Promise.all(promises);
    return results.filter((record): record is DetectionRecord => Boolean(record));
  }

  /** Single-image API. Prefer the batched version for feed loads. */
  /**
   * The photo's pose as a short instruction for the try-on generator, or null.
   * Uncached and best-effort: a missing pose only means the default pose is used.
   */
  async describePose(imageUrl: string): Promise<string | null> {
    try {
      const { data, error } = await supabase.functions.invoke('garment-detection', { body: { mode: 'pose', imageUrl } });
      if (error || !data?.success) return null;
      return typeof data.pose === 'string' && data.pose.trim() ? data.pose.trim().slice(0, 300) : null;
    } catch {
      return null;
    }
  }

  async getHotspotsForImage(source: string | HotspotDetectionSource): Promise<Hotspot[]> {
    const imageUrl = typeof source === 'string' ? source : source.imageUrl;
    const map = await this.getHotspotsForImages([source]);
    return map.get(imageUrl) ?? [];
  }

  /**
   * Batched API. Returns a Map<imageUrl, Hotspot[]>; any URL that fails or
   * has no detected garments returns an empty array (not omitted).
   */
  async getHotspotsForImages(
    inputs: Array<string | HotspotDetectionSource>,
  ): Promise<Map<string, Hotspot[]>> {
    const out = new Map<string, Hotspot[]>();
    if (!inputs.length) return out;

    // Deduplicate input so we don't multi-fetch the same URL.
    const sourcesByUrl = new Map<string, HotspotDetectionSource>();
    for (const input of inputs) {
      const source = typeof input === 'string' ? { imageUrl: input } : input;
      if (source.imageUrl) sourcesByUrl.set(source.imageUrl, source);
    }
    const unique = Array.from(sourcesByUrl.keys());

    // Layer 1: AsyncStorage
    const stillNeeded: string[] = [];
    await Promise.all(
      unique.map(async (url) => {
        const local = await readLocal(url);
        if (local) {
          out.set(url, filterSelectableHotspots(local));
        } else {
          stillNeeded.push(url);
        }
      }),
    );
    if (!stillNeeded.length) return out;

    // Layer 2: Supabase table
    const tableHits = await readRemoteTable(stillNeeded);
    for (const [url, hs] of tableHits) {
      out.set(url, filterSelectableHotspots(hs));
      writeLocal(url, hs); // cache raw — filter happens at read time
    }

    const remaining = stillNeeded.filter((url) => !tableHits.has(url));
    if (!remaining.length) return out;

    // Layer 3: small queued batches; never drop images beyond the first batch.
    const detectionResults = await this.detectMissing(
      remaining.map((url) => sourcesByUrl.get(url)!),
    );
    for (const rec of detectionResults) {
      // A timeout is not a successful "no garments" result. Let a later view retry.
      if (rec.retryable) {
        console.warn('hotspotService: detection incomplete', rec.error ?? 'Retry on a later view');
        continue;
      }
      out.set(rec.imageUrl, filterSelectableHotspots(rec.hotspots));
      // Preserve the server's version in the local envelope. If an older
      // deployed function answers during a rollout, the next read rejects
      // it instead of accidentally blessing stale geometry as current.
      writeLocal(rec.imageUrl, rec.hotspots, rec.detectorVersion);
    }

    // Any URL still missing → fill with empty so callers can rely on the key existing.
    for (const url of remaining) {
      if (!out.has(url)) out.set(url, []);
    }

    return out;
  }

  /** Clear the local cache. Used by pull-to-refresh. */
  async clearLocalCache(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const ours = keys.filter((k) => k.startsWith(LOCAL_CACHE_PREFIX));
      if (ours.length) await AsyncStorage.multiRemove(ours);
    } catch (err) {
      console.warn('hotspotService: clearLocalCache failed', err);
    }
  }
}

export const hotspotService = new HotspotService();
