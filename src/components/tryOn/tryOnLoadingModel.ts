export type TryOnLoadingState = 'preparing' | 'creating' | 'saving' | 'done' | 'slow' | 'background' | 'failed';
export type TryOnLoadingPhase = 'preparing' | 'creating' | 'saving' | 'done' | 'failed';
export type TryOnLoadingKind = 'tryon' | 'color' | 'pose' | 'location' | 'video';

export interface TryOnLoadingItem {
  imageUrl: string;
  name: string;
  label?: string;
}

export interface TryOnLoadingSession {
  id: number;
  startedAt: number;
  phase: TryOnLoadingPhase;
  phaseStartedAt: number;
  creatingStartedAt?: number;
  items: TryOnLoadingItem[];
  kind?: TryOnLoadingKind;
}

export interface TryOnLoadingPresentation {
  progress: number;
  state: TryOnLoadingState;
  message: string;
  activeItem?: TryOnLoadingItem;
}

export const TRY_ON_LOADING_SEGMENTS = {
  intro: { start: 0, end: 30, loop: false },
  loop: { start: 30, end: 150, loop: true },
  loop_slow: { start: 150, end: 330, loop: true },
  finish: { start: 330, end: 351, loop: false },
} as const;
export const TRY_ON_LOADING_STILL_FRAME = 90 / 352;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Round down so the estimate can never display completion ahead of the real photo. */
export function getTryOnLoadingPercentage(progress: number, state: TryOnLoadingState): number {
  if (state === 'done') return 100;
  return Math.min(99, Math.floor(clamp(Number.isFinite(progress) ? progress : 0, 0, 1) * 100));
}

/** Estimates waiting time only. Completion is exclusively a real app event. */
export function getTryOnLoadingPresentation(
  session: TryOnLoadingSession,
  now: number,
  previousProgress = 0,
): TryOnLoadingPresentation {
  const elapsed = Math.max(0, now - session.startedAt);
  const phaseElapsed = Math.max(0, now - session.phaseStartedAt);
  const kind = session.kind ?? 'tryon';
  const video = kind === 'video';
  let state: TryOnLoadingState = session.phase;
  if (!['done', 'failed'].includes(session.phase)) {
    if (elapsed >= (video ? 300000 : 150000)) state = 'background';
    else if (elapsed >= (video ? 150000 : 45000) && (session.phase !== 'saving' || phaseElapsed > 5000)) state = 'slow';
  }

  let progress = previousProgress;
  if (session.phase === 'done') progress = 1;
  else if (session.phase === 'preparing') progress = 0.1 * (1 - Math.exp(-elapsed / 1200));
  else if (session.phase === 'saving') progress = 0.94 + 0.05 * (1 - Math.exp(-phaseElapsed / 1800));
  else if (session.phase === 'creating') {
    const creatingElapsed = Math.max(0, now - (session.creatingStartedAt ?? session.phaseStartedAt)) / (video ? 4 : 1);
    // Keep visible movement throughout the usual 30–40s window instead of
    // reaching the high eighties early and appearing stuck there.
    const milestones = [[0, kind === 'tryon' ? 0.1 : 0], [5000, 0.28], [10000, 0.46], [15000, 0.62], [20000, 0.76], [27000, 0.9], [40000, 0.94]];
    if (creatingElapsed > 40000) progress = 0.94 + 0.03 * (1 - Math.exp(-(creatingElapsed - 40000) / 90000));
    else {
      const endIndex = milestones.findIndex(([time]) => time >= creatingElapsed);
      const [endTime, endProgress] = milestones[Math.max(1, endIndex)];
      const [startTime, startProgress] = milestones[Math.max(0, endIndex - 1)];
      progress = startProgress + (endProgress - startProgress) * (creatingElapsed - startTime) / (endTime - startTime);
    }
  }
  progress = session.phase === 'done' ? 1 : session.phase === 'failed' ? previousProgress
    : Math.max(previousProgress, clamp(progress, 0, session.phase === 'saving' ? 0.99 : 0.97));

  const carouselStep = Math.floor(Math.max(0, elapsed - 600) / 1900);
  const itemIndex = carouselStep % Math.max(1, session.items.length);
  const item = session.items[itemIndex];
  const label = (item?.label || item?.name || 'outfit').replace(/\s+/g, ' ').trim().toLowerCase();
  const shortLabel = label.length > 22 ? 'outfit' : label;
  const creatingMessages = [
    `Fitting your ${shortLabel}…`,
    `Matching your ${shortLabel}…`,
    'Getting the fit just right…',
    'Keeping every detail sharp…',
  ];
  const messages: Record<TryOnLoadingState, string> = {
    preparing: 'Getting your outfit ready…',
    creating: elapsed >= 25000 ? 'Adding the final details…' : creatingMessages[carouselStep % creatingMessages.length],
    saving: 'Almost ready…',
    done: 'Your look is ready.',
    slow: 'Taking a little longer. Still working…',
    background: 'Still working. Ready in your Profile.',
    failed: 'We couldn’t finish this try-on.',
  };
  if (kind !== 'tryon') {
    const actionMessages = {
      color: [`Updating your ${shortLabel}…`, 'Keeping the fabric texture…', 'Preserving the outfit details…', 'Finishing the color change…'],
      pose: ['Adjusting your pose…', 'Keeping your outfit in place…', 'Refining the fit and proportions…', 'Adding the final details…'],
      location: ['Changing your location…', 'Matching the light and shadows…', 'Keeping your look consistent…', 'Adding the final details…'],
      video: ['Bringing your look to life…', 'Adding natural movement…', 'Keeping your outfit details…', 'Rendering your video…'],
    }[kind];
    messages.preparing = video ? 'Getting your video ready…' : 'Getting your changes ready…';
    messages.creating = actionMessages[carouselStep % actionMessages.length];
    messages.saving = video ? 'Loading your video…' : 'Almost ready…';
    messages.done = video ? 'Your video is ready.' : 'Your look is ready.';
    messages.slow = video ? 'Your video is still being created…' : messages.slow;
    messages.background = video ? 'Still working. Check Profile for video.' : messages.background;
    messages.failed = video ? 'We couldn’t finish your video.' : 'We couldn’t finish these changes.';
  }
  return { progress, state, message: messages[state], activeItem: state === 'done' || state === 'failed' ? undefined : item };
}

export function updateTryOnLoadingPhase(session: TryOnLoadingSession, phase: TryOnLoadingPhase, now: number): TryOnLoadingSession {
  if (session.phase === phase) return session;
  return { ...session, phase, phaseStartedAt: now,
    creatingStartedAt: phase === 'creating' ? session.creatingStartedAt ?? now : session.creatingStartedAt };
}

/** Continue observing the same server job; never restart generation on a slow wait. */
export async function waitForTryOnLoadingResult<T extends { processing_status?: string; result_image_url?: string }>(
  pollWindow: () => Promise<T | null>,
  isCurrent: () => boolean,
): Promise<T | null> {
  for (let window = 0; window < 5 && isCurrent(); window++) {
    const result = await pollWindow();
    if (!isCurrent()) return null;
    if (result?.result_image_url || result?.processing_status === 'failed') return result;
  }
  return null;
}

export async function preloadTryOnImage(load: () => Promise<boolean>, timeoutMs = 15000): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    const ready = await Promise.race([
      load(), new Promise<boolean>((_, reject) => { timer = setTimeout(() => reject(new Error('Result image download timed out')), timeoutMs); }),
    ]);
    if (!ready) throw new Error('Result image could not be loaded');
  } finally { clearTimeout(timer!); }
}
