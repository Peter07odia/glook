import { useCallback, useEffect, useRef, useState } from 'react';
import { reverseImageSearchService } from '../../services/reverseImageSearchService';
import { hotspotService, type Hotspot } from '../../services/hotspotService';
import type { SearchResult } from '../../services/search';
import { finderSelectionKey, prepareFinderHotspots } from './finderSelection';
import { finderProductDetailsService } from '../../services/finderProductDetailsService';

type Prepared = { uploadedImageUrl: string; localUri: string };
type Match = { results: SearchResult[]; thumbnail: string };
const initial = { imageUri: null as string | null, selected: null as Hotspot | null, thumbnail: null as string | null,
  hotspots: [] as Hotspot[], results: [] as SearchResult[], searching: false, detecting: false, error: null as string | null };

/** A photo owns its detections and searches. Switching items never reuses another photo's response. */
export function useFinderPhotoSearch(userId: string | null) {
  const [state, setState] = useState(initial);
  const epoch = useRef(0), request = useRef(0), source = useRef<string | null>(null), currentKey = useRef('whole');
  const jobs = useRef(new Map<string, Promise<Match>>());
  const controllers = useRef(new Set<AbortController>());
  const whole = useRef<Promise<Prepared> | null>(null);
  const activeSelection = useRef<{ hotspot: Hotspot | null; croppedUri?: string }>({ hotspot: null });
  const invalidate = useCallback(() => {
    epoch.current++; request.current++;
    controllers.current.forEach(controller => controller.abort()); controllers.current.clear();
    jobs.current.clear(); whole.current = null; source.current = null;
  }, []);
  const reset = useCallback(() => { invalidate(); activeSelection.current = { hotspot: null }; setState(initial); }, [invalidate]);
  useEffect(() => { reset(); return invalidate; }, [userId, reset, invalidate]);

  const search = useCallback(async (key: string, hotspot: Hotspot | null, prepare: (signal: AbortSignal) => Promise<Prepared>) => {
    const session = epoch.current, selection = ++request.current;
    currentKey.current = key;
    setState(previous => ({ ...previous, selected: hotspot, thumbnail: hotspot ? null : source.current,
      searching: true, error: null, results: [] }));
    let job = jobs.current.get(key);
    if (!job) {
      const controller = new AbortController(); controllers.current.add(controller);
      job = (async () => {
        const prepared = await prepare(controller.signal);
        if (epoch.current !== session || controller.signal.aborted) throw new Error('Photo search cancelled');
        if (currentKey.current === key) setState(previous => ({ ...previous, thumbnail: prepared.localUri }));
        const results = await reverseImageSearchService.searchUploadedImage(prepared.uploadedImageUrl, controller.signal);
        const match = { results, thumbnail: prepared.localUri };
        // Lens results appear immediately. Verify a bounded first set, then check
        // later cards on tap. Keep the per-selection cache updated as pages finish.
        void (async () => {
          for (let offset = 0; offset < Math.min(results.length, 8); offset += 4) {
            if (controller.signal.aborted || epoch.current !== session) break;
            const batch = results.slice(offset, offset + 4);
            try {
              const checked = await finderProductDetailsService.enrichBatch(batch, controller.signal);
              if (controller.signal.aborted || epoch.current !== session) break;
              const byId = new Map(batch.map((item, index) => [item.id, checked[index]]));
              match.results = match.results.flatMap(item => byId.has(item.id) ? byId.get(item.id) ? [byId.get(item.id)!] : [] : [item]);
              if (currentKey.current === key) setState(previous => ({ ...previous, results: match.results }));
            } catch { /* Keep candidates retryable if the details service is temporarily unavailable. */ }
          }
        })().finally(() => controllers.current.delete(controller));
        return match;
      })().catch(error => { controllers.current.delete(controller); throw error; });
      jobs.current.set(key, job);
    }
    try {
      const match = await job;
      if (epoch.current === session && request.current === selection) setState(previous => ({ ...previous, ...match, searching: false }));
    } catch (error) {
      if (epoch.current !== session) return;
      if (jobs.current.get(key) === job) jobs.current.delete(key);
      if (request.current === selection) setState(previous => ({ ...previous, searching: false,
        error: error instanceof Error && error.name !== 'AbortError' ? error.message : 'The search took too long. Please try again.' }));
    }
  }, []);

  const start = useCallback((uri: string) => {
    reset(); source.current = uri; const session = epoch.current;
    setState({ ...initial, imageUri: uri, thumbnail: uri, searching: true, detecting: true });
    const controller = new AbortController(); controllers.current.add(controller);
    const prepared = reverseImageSearchService.prepareImage(uri, userId, undefined, controller.signal)
      .finally(() => controllers.current.delete(controller));
    whole.current = prepared;
    // Start detection as soon as upload completes, in parallel with Lens.
    void prepared.then(async ({ uploadedImageUrl }) => {
      if (session !== epoch.current) return;
      const hotspots = await hotspotService.getHotspotsForImage(uploadedImageUrl);
      if (session === epoch.current) setState(previous => ({ ...previous, hotspots: prepareFinderHotspots(hotspots), detecting: false }));
    }).catch(() => {
      if (session === epoch.current) setState(previous => ({ ...previous, detecting: false }));
    });
    void prepared.catch(() => { if (session === epoch.current) whole.current = null; });
    activeSelection.current = { hotspot: null };
    void search('whole', null, () => prepared);
  }, [userId, reset, search]);

  const select = useCallback((hotspot: Hotspot | null, croppedUri?: string) => {
    if (!source.current || (!hotspot && !whole.current)) return;
    activeSelection.current = { hotspot, croppedUri };
    const uri = source.current;
    const prepared = whole.current;
    void search(hotspot ? `${croppedUri ? 'manual:' : ''}${finderSelectionKey(hotspot)}` : 'whole', hotspot,
      signal => hotspot ? reverseImageSearchService.prepareImage(croppedUri || uri, userId, croppedUri ? undefined : hotspot.bbox, signal) : prepared);
  }, [userId, search]);
  const retry = useCallback(() => {
    // An upload failure needs a new whole-photo upload; a failed selection retries only that selection.
    if (currentKey.current === 'whole' && !whole.current && source.current) start(source.current);
    else select(activeSelection.current.hotspot, activeSelection.current.croppedUri);
  }, [start, select]);
  return { ...state, start, select, reset, retry };
}
