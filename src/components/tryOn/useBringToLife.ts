import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  TryOnVariation,
  virtualTryOnService,
} from '../../services/virtualTryOnService';
import {
  getVideoGenerationRecovery,
  type VideoGenerationRecovery,
  type VideoStartRecovery,
} from '../../services/videoGenerationRequest';

export interface BringToLifeInput {
  resultId: string;
  imageUrl: string | null;
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
  resumeOnly?: boolean;
  /** Make a new video even though this look already has one. */
  forceNew?: boolean;
  signal?: AbortSignal;
}

const VIDEO_IN_PROGRESS_TITLE = 'A video is already on the way';
const VIDEO_IN_PROGRESS_MESSAGE = 'Another video for this look is still being made. You can start this one when it is ready.';

const isVideoInProgressError = (error?: string, message?: string): boolean =>
  error === 'VIDEO_IN_PROGRESS' || /still being made/i.test(message ?? '') || /still being made/i.test(error ?? '');

/** Asks before spending a credit on a second video for the same look. */
const confirmNewVideo = (): Promise<boolean> => new Promise(resolve => {
  Alert.alert(
    'This look already has a video',
    'Make a new one? It will use a different style and 1 video credit.',
    [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Make a new video', onPress: () => resolve(true) },
    ],
    { cancelable: true, onDismiss: () => resolve(false) },
  );
});

export type BringToLifeOutcome = 'completed' | 'processing' | 'failed' | 'cancelled';

export const shouldReleaseAutoResume = (outcome: BringToLifeOutcome): boolean =>
  outcome !== 'completed';

export const canApplyCanvasVideoRefresh = (
  requestedResultId: string,
  currentResultId: string | null,
  refreshedResultId: string,
): boolean => requestedResultId === currentResultId && refreshedResultId === requestedResultId;

export interface BringToLifeDeps {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
  setProgress?: (label: string | null, pct: number) => void;
  showSuccessAlert?: boolean;
}

/**
 * Pure, renderer-free video-generation flow. Unit-tested directly.
 * generate -> (already-exists / Pro-gate handling) -> poll -> success.
 */
export async function runBringToLife(
  input: BringToLifeInput,
  deps: BringToLifeDeps = {},
): Promise<BringToLifeOutcome> {
  const {
    onUpgrade,
    onVideoGenerated,
    onAfterSuccess,
    setProgress,
    showSuccessAlert = true,
  } = deps;
  if (input.signal?.aborted) return 'cancelled';
  if (!input.resultId) return 'failed';
  if (!input.imageUrl && !input.resumeOnly) {
    Alert.alert('Image Unavailable', 'Select a look to bring to life.');
    return 'failed';
  }

  setProgress?.('Starting video generation...', 10);

  try {
    let recovery: VideoGenerationRecovery | undefined;
    let startRecovery: VideoStartRecovery | undefined;
    if (!input.resumeOnly) {
      const result = await virtualTryOnService.generateVideoForResult(input.resultId, {
        variationId: input.variationId ?? null,
        variationType: input.variationType,
        variationValue: input.variationValue ?? null,
        variationLabel: input.variationLabel ?? null,
        imageUrl: input.imageUrl,
        ...(input.forceNew ? { forceNew: true } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      });
      if (input.signal?.aborted) return 'cancelled';

      if (!result.success) {
        if (result.error === 'VIDEO_ALREADY_EXISTS') {
          const makeNew = await confirmNewVideo();
          if (input.signal?.aborted || !makeNew) return 'cancelled';
          return runBringToLife({ ...input, forceNew: true }, deps);
        }
        if (isVideoInProgressError(result.error, result.message)) {
          Alert.alert(VIDEO_IN_PROGRESS_TITLE, VIDEO_IN_PROGRESS_MESSAGE);
          return 'cancelled';
        }
        throw new Error(result.message);
      }
      recovery = getVideoGenerationRecovery(result);
      startRecovery = result.startRecovery;
    }

    setProgress?.('Bringing your try-on to life...', 50);

    const completed = await virtualTryOnService.pollVideoGeneration(input.resultId, {
      ...(recovery ? { recovery } : {}),
      ...(startRecovery ? { startRecovery } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (input.signal?.aborted) return 'cancelled';

    if (completed?.result_video_url) {
      setProgress?.('Video ready!', 100);
      onVideoGenerated?.();
      if (showSuccessAlert) {
        Alert.alert(
          'Success!',
          input.variationLabel
            ? `Your "${input.variationLabel}" look has been brought to life!`
            : 'Your try-on has been brought to life! You can now view the video.',
          [{ text: 'Great!', onPress: () => onAfterSuccess?.() }],
        );
      } else {
        onAfterSuccess?.();
      }
      return 'completed';
    } else if (completed?.processing_metadata?.video_generation_status === 'failed'
      || (completed?.processing_status === 'failed' && completed?.processing_metadata?.video_generation_status !== 'processing')) {
      throw new Error('Video generation failed');
    } else if (completed?.processing_status === 'processing' || completed?.processing_metadata?.video_generation_status === 'processing') {
      Alert.alert(
        'Video Still Processing',
        'Your video is still being created. You can leave this screen and check back later.',
        [{ text: 'OK' }],
      );
      return 'processing';
    } else {
      Alert.alert(
        'Video Status Unavailable',
        'The connection was interrupted. Your video request may still be running. Check this look again before starting another video.',
        [{ text: 'OK' }],
      );
      return 'processing';
    }
  } catch (error) {
    if (input.signal?.aborted) return 'cancelled';
    const message = error instanceof Error ? error.message : '';
    // A Pro user who has spent their monthly allotment: the backend phrases this
    // as "used all your AI videos this month" (no "Pro feature"/"Upgrade"). Show a
    // distinct dialog without an "Upgrade to Pro" button — they're already Pro.
    const isCreditsDepleted = /used all your ai videos|this month/i.test(message);
    const isProGated = !isCreditsDepleted && /pro feature|video pack|upgrade/i.test(message);
    if (isCreditsDepleted) {
      Alert.alert(
        "You're out of video credits",
        message ||
          "You've used all your AI videos this month. They reset on your renewal date, or grab a Video Pack to keep going.",
        onUpgrade
          ? [
              { text: 'Not now', style: 'cancel' },
              { text: 'Get Pack', onPress: () => onUpgrade() },
            ]
          : [{ text: 'OK' }],
      );
    } else if (isProGated) {
      Alert.alert(
        'Bring looks to life with Pro',
        message || 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.',
        onUpgrade
          ? [
              { text: 'Not now', style: 'cancel' },
              { text: 'Upgrade', onPress: () => onUpgrade() },
            ]
          : [{ text: 'OK' }],
      );
    } else {
      Alert.alert(
        'Video Generation Failed',
        "Sorry, we couldn't create a video for your try-on result. Please try again later.",
        [{ text: 'OK' }],
      );
    }
    return 'failed';
  }
}

export interface UseBringToLifeArgs {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
  showSuccessAlert?: boolean;
}

/** Thin React wrapper: owns progress/loading state, delegates to runBringToLife. */
export function useBringToLife(args: UseBringToLifeArgs = {}) {
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [progressPercentage, setProgressPercentage] = useState(0);
  const activeRunIdRef = useRef(0);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const callbacksRef = useRef(args);
  callbacksRef.current = args;

  const cancelBringToLife = useCallback(() => {
    activeRunIdRef.current += 1;
    activeAbortControllerRef.current?.abort();
    activeAbortControllerRef.current = null;
    setIsGeneratingVideo(false);
    setProgressLabel(null);
    setProgressPercentage(0);
  }, []);

  const bringToLife = useCallback(
    async (input: BringToLifeInput) => {
      const runId = ++activeRunIdRef.current;
      activeAbortControllerRef.current?.abort();
      const abortController = new AbortController();
      activeAbortControllerRef.current = abortController;
      const relayExternalAbort = () => abortController.abort();
      if (input.signal?.aborted) {
        abortController.abort();
      } else {
        input.signal?.addEventListener('abort', relayExternalAbort, { once: true });
      }
      const isActiveRun = () => activeRunIdRef.current === runId && !abortController.signal.aborted;
      setIsGeneratingVideo(true);
      try {
        return await runBringToLife({ ...input, signal: abortController.signal }, {
          onUpgrade: () => {
            if (isActiveRun()) callbacksRef.current.onUpgrade?.();
          },
          onVideoGenerated: () => {
            if (isActiveRun()) callbacksRef.current.onVideoGenerated?.();
          },
          onAfterSuccess: () => {
            if (isActiveRun()) callbacksRef.current.onAfterSuccess?.();
          },
          setProgress: (label, pct) => {
            if (isActiveRun()) {
              setProgressLabel(label);
              setProgressPercentage(pct);
            }
          },
          showSuccessAlert: callbacksRef.current.showSuccessAlert,
        });
      } finally {
        input.signal?.removeEventListener('abort', relayExternalAbort);
        if (activeRunIdRef.current === runId) {
          activeAbortControllerRef.current = null;
          setIsGeneratingVideo(false);
          setProgressLabel(null);
          setProgressPercentage(0);
        }
      }
    },
    [],
  );

  return {
    bringToLife,
    cancelBringToLife,
    isGeneratingVideo,
    progressLabel,
    progressPercentage,
  };
}
