import { useCallback, useEffect, useRef, useState } from 'react';
import { reverseImageSearchService } from '../../services/reverseImageSearchService';
import { hotspotService, type Hotspot } from '../../services/hotspotService';
import type { SearchResult } from '../../services/search';
import { finderSelectionKey, prepareFinderHotspots } from './finderSelection';
import { finderProductDetailsService } from '../../services/finderProductDetailsService';

type Prepared = { uploadedImageUrl: string; localUri: string };
type Match = { results: SearchResult[]; thumbnail: string; uploadedImageUrl: string };
type Selection = { hotspot: Hotspot | null; croppedUri?: string };
/** A detected piece's matches plus its uploaded crop, the fallback garment for Try on this look. */
export type PieceMatch = Match;
const initial = { imageUri: null as string | null, selected: null as Hotspot | null, thumbnail: null as string | null,
  hotspots: [] as Hotspot[], results: [] as SearchResult[], searching: false, detecting: false, error: null as string | null };
type FinderState = typeof initial;

/**
 * The last Finder photo outlives the Search screen, so leaving for Try On (or
 * anywhere else) and coming back resumes the same photo, dots and paid searches.
 * Only completed work is kept; ✕, a new photo, a text search or another
 * account clears it.
 */
type FinderSession = {
  userId: string; savedAt: number; state: FinderState; source: string; prepared: Prepared | null;
  settled: Map<string, Match>; currentKey: string; selection: Selection; pose: string | null | undefined;
};
const SESSION_TTL_MS = 2 * 60 * 60_000;
let savedSession: FinderSession | null = null;
function restorableSession(userId: string | null): FinderSession | null {
  return savedSession && userId && savedSession.userId === userId && Date.now() - savedSession.savedAt < SESSION_TTL_MS
    ? savedSession : null;
}
/** Test seam: forget the remembered photo. */
export function clearFinderSession() { savedSession = null; }

/** A photo owns its detections and searches. Switching items never reuses another photo's response. */
export function useFinderPhotoSearch(userId: string | null) {
  // Restore synchronously so a returning visit renders the photo on its first frame.
  const [state, setState] = useState<FinderState>(() => {
    const session = restorableSession(userId);
    return session ? { ...session.state, searching: false, detecting: false, error: null } : initial;
  });
  const stateRef = useRef(state); stateRef.current = state;
  const epoch = useRef(0), request = useRef(0), source = useRef<string | null>(null), currentKey = useRef('whole');
  const jobs = useRef(new Map<string, Promise<Match>>());
  const settled = useRef(new Map<string, Match>());
  const controllers = useRef(new Set<AbortController>());
  const whole = useRef<Promise<Prepared> | null>(null);
  const preparedValue = useRef<Prepared | null>(null);
  const pose = useRef<{ value: string | null | undefined; pending: Promise<string | null> | null }>({ value: undefined, pending: null });
  const activeSelection = useRef<Selection>({ hotspot: null });
  const invalidate = useCallback(() => {
    epoch.current++; request.current++;
    controllers.current.forEach(controller => controller.abort()); controllers.current.clear();
    jobs.current.clear(); settled.current.clear(); whole.current = null; preparedValue.current = null; source.current = null;
    pose.current = { value: undefined, pending: null };
  }, []);
  const reset = useCallback(() => {
    invalidate(); activeSelection.current = { hotspot: null }; savedSession = null; setState(initial);
  }, [invalidate]);

  /** One Lens search per selection key, shared by item taps and "Try on this look". */
  const ensureJob = useCallback((key: string, prepare: (signal: AbortSignal) => Promise<Prepared>): Promise<Match> => {
    const existing = jobs.current.get(key);
    if (existing) return existing;
    const session = epoch.current;
    const controller = new AbortController(); controllers.current.add(controller);
    const job = (async () => {
      const prepared = await prepare(controller.signal);
      if (epoch.current !== session || controller.signal.aborted) throw new Error('Photo search cancelled');
      if (currentKey.current === key) setState(previous => ({ ...previous, thumbnail: prepared.localUri }));
      const results = await reverseImageSearchService.searchUploadedImage(prepared.uploadedImageUrl, controller.signal);
      const match: Match = { results, thumbnail: prepared.localUri, uploadedImageUrl: prepared.uploadedImageUrl };
      if (epoch.current === session) settled.current.set(key, match);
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
    })().catch(error => {
      controllers.current.delete(controller);
      if (jobs.current.get(key) === job) jobs.current.delete(key);
      throw error;
    });
    jobs.current.set(key, job);
    return job;
  }, []);

  const search = useCallback(async (key: string, hotspot: Hotspot | null, prepare: (signal: AbortSignal) => Promise<Prepared>) => {
    const session = epoch.current, selection = ++request.current;
    currentKey.current = key;
    setState(previous => ({ ...previous, selected: hotspot, thumbnail: hotspot ? null : source.current,
      searching: true, error: null, results: [] }));
    const job = ensureJob(key, prepare);
    try {
      const match = await job;
      if (epoch.current === session && request.current === selection) setState(previous => ({ ...previous,
        results: match.results, thumbnail: match.thumbnail, searching: false }));
    } catch (error) {
      if (epoch.current !== session) return;
      if (request.current === selection) setState(previous => ({ ...previous, searching: false,
        error: error instanceof Error && error.name !== 'AbortError' ? error.message : 'The search took too long. Please try again.' }));
    }
  }, [ensureJob]);

  const detect = useCallback((uploadedImageUrl: string) => {
    const session = epoch.current;
    setState(previous => ({ ...previous, detecting: true }));
    void hotspotService.getHotspotsForImage(uploadedImageUrl).then(hotspots => {
      if (session === epoch.current) setState(previous => ({ ...previous, hotspots: prepareFinderHotspots(hotspots), detecting: false }));
    }).catch(() => {
      if (session === epoch.current) setState(previous => ({ ...previous, detecting: false }));
    });
  }, []);

  const start = useCallback((uri: string) => {
    reset(); source.current = uri; const session = epoch.current;
    setState({ ...initial, imageUri: uri, thumbnail: uri, searching: true, detecting: true });
    const controller = new AbortController(); controllers.current.add(controller);
    const prepared = reverseImageSearchService.prepareImage(uri, userId, undefined, controller.signal)
      .finally(() => controllers.current.delete(controller));
    whole.current = prepared;
    // Start detection as soon as upload completes, in parallel with Lens.
    void prepared.then(value => {
      if (session !== epoch.current) return;
      preparedValue.current = value;
      detect(value.uploadedImageUrl);
    }).catch(() => {
      if (session === epoch.current) setState(previous => ({ ...previous, detecting: false }));
    });
    void prepared.catch(() => { if (session === epoch.current) whole.current = null; });
    activeSelection.current = { hotspot: null };
    void search('whole', null, () => prepared);
  }, [userId, reset, search, detect]);

  const select = useCallback((hotspot: Hotspot | null, croppedUri?: string) => {
    if (!source.current || (!hotspot && !whole.current)) return;
    activeSelection.current = { hotspot, croppedUri };
    const uri = source.current;
    const prepared = whole.current;
    void search(hotspot ? `${croppedUri ? 'manual:' : ''}${finderSelectionKey(hotspot)}` : 'whole', hotspot,
      signal => hotspot ? reverseImageSearchService.prepareImage(croppedUri || uri, userId, croppedUri ? undefined : hotspot.bbox, signal) : prepared);
  }, [userId, search]);

  /**
   * Matches for one detected piece, reusing (or seeding) the same cached search
   * a tap on that piece runs, so the look never pays twice for one item.
   * The first four listings are store-checked before returning.
   */
  const matchFor = useCallback(async (hotspot: Hotspot): Promise<PieceMatch> => {
    const uri = source.current;
    if (!uri) throw new Error('Photo search cancelled');
    const session = epoch.current;
    const match = await ensureJob(finderSelectionKey(hotspot),
      signal => reverseImageSearchService.prepareImage(uri, userId, hotspot.bbox, signal));
    const top = match.results.slice(0, 4);
    let checked: Array<SearchResult | null> = top;
    try { checked = await finderProductDetailsService.enrichBatch(top); } catch { /* Unchecked listings are still usable. */ }
    if (session !== epoch.current) throw new Error('Photo search cancelled');
    return { ...match, results: [...checked.filter((item): item is SearchResult => item !== null), ...match.results.slice(4)] };
  }, [userId, ensureJob]);

  /** The photo's pose as a try-on instruction, fetched once per photo. Null when unavailable. */
  const poseFor = useCallback((): Promise<string | null> => {
    if (pose.current.value !== undefined) return Promise.resolve(pose.current.value);
    if (pose.current.pending) return pose.current.pending;
    const prepared = whole.current;
    if (!prepared) return Promise.resolve(null);
    const session = epoch.current;
    const pending = prepared.then(value => hotspotService.describePose(value.uploadedImageUrl)).catch(() => null).then(value => {
      if (session !== epoch.current) return value;
      // Keep a found pose for this photo; a miss may be transient, so allow another try.
      pose.current = value ? { value, pending: null } : { value: undefined, pending: null };
      return value;
    });
    pose.current = { value: undefined, pending };
    return pending;
  }, []);

  const retry = useCallback(() => {
    // An upload failure needs a new whole-photo upload; a failed selection retries only that selection.
    if (currentKey.current === 'whole' && !whole.current && source.current) start(source.current);
    else select(activeSelection.current.hotspot, activeSelection.current.croppedUri);
  }, [start, select]);

  // Resume the remembered photo for this account, or start clean. On leaving,
  // remember the photo and everything already paid for, then stop in-flight work.
  useEffect(() => {
    const session = restorableSession(userId);
    if (session) {
      source.current = session.source;
      currentKey.current = session.currentKey;
      activeSelection.current = session.selection;
      if (!session.prepared) {
        start(session.source); // The upload never finished; nothing reusable yet.
      } else {
        settled.current = new Map(session.settled);
        jobs.current = new Map([...session.settled].map(([key, match]) => [key, Promise.resolve(match)]));
        preparedValue.current = session.prepared;
        whole.current = Promise.resolve(session.prepared);
        pose.current = { value: session.pose, pending: null };
        if (!session.state.hotspots.length) detect(session.prepared.uploadedImageUrl);
        if (!session.settled.has(session.currentKey)) select(session.selection.hotspot, session.selection.croppedUri);
      }
    } else {
      reset();
    }
    return () => {
      const current = stateRef.current;
      if (userId && source.current && current.imageUri) {
        savedSession = {
          userId, savedAt: Date.now(), state: current, source: source.current, prepared: preparedValue.current,
          settled: new Map(settled.current), currentKey: currentKey.current, selection: activeSelection.current,
          pose: pose.current.value,
        };
      }
      invalidate();
    };
    // Mount and account changes only; the callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return { ...state, start, select, reset, retry, matchFor, poseFor };
}
