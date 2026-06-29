import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import {
  TryOnVariation,
  virtualTryOnService,
} from '../../services/virtualTryOnService';
import {
  getVideoGenerationRecovery,
  type VideoGenerationRecovery,
} from '../../services/videoGenerationRequest';

export interface BringToLifeInput {
  resultId: string;
  imageUrl: string | null;
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
  resumeOnly?: boolean;
}

export interface BringToLifeDeps {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
  setProgress?: (label: string | null, pct: number) => void;
}

/**
 * Pure, renderer-free video-generation flow. Unit-tested directly.
 * generate -> (already-exists / Pro-gate handling) -> poll -> success.
 */
export async function runBringToLife(input: BringToLifeInput, deps: BringToLifeDeps = {}): Promise<void> {
  const { onUpgrade, onVideoGenerated, onAfterSuccess, setProgress } = deps;
  if (!input.resultId) return;
  if (!input.imageUrl && !input.resumeOnly) {
    Alert.alert('Image Unavailable', 'Select a look to bring to life.');
    return;
  }

  setProgress?.('Starting video generation...', 10);

  try {
    let recovery: VideoGenerationRecovery | undefined;
    if (!input.resumeOnly) {
      const result = await virtualTryOnService.generateVideoForResult(input.resultId, {
        variationId: input.variationId ?? null,
        variationType: input.variationType,
        variationValue: input.variationValue ?? null,
        variationLabel: input.variationLabel ?? null,
        imageUrl: input.imageUrl,
      });

      if (!result.success) {
        if (result.error === 'VIDEO_ALREADY_EXISTS') {
          Alert.alert('Video Already Exists', 'This try-on result already has a video!');
          return;
        }
        throw new Error(result.message);
      }
      recovery = getVideoGenerationRecovery(result);
    }

    setProgress?.('Bringing your try-on to life...', 50);

    const completed = recovery
      ? await virtualTryOnService.pollVideoGeneration(input.resultId, undefined, recovery)
      : await virtualTryOnService.pollVideoGeneration(input.resultId);

    if (completed?.result_video_url) {
      setProgress?.('Video ready!', 100);
      onVideoGenerated?.();
      Alert.alert(
        'Success!',
        input.variationLabel
          ? `Your "${input.variationLabel}" look has been brought to life!`
          : 'Your try-on has been brought to life! You can now view the video.',
        [{ text: 'Great!', onPress: () => onAfterSuccess?.() }],
      );
    } else if (completed?.processing_status === 'processing') {
      Alert.alert(
        'Video Still Processing',
        'Your video is still being created. You can leave this screen and check back later.',
        [{ text: 'OK' }],
      );
    } else {
      throw new Error('Video generation timed out or failed');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const isProGated = /pro feature|video pack|upgrade/i.test(message);
    if (isProGated) {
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
  }
}

export interface UseBringToLifeArgs {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
}

/** Thin React wrapper: owns progress/loading state, delegates to runBringToLife. */
export function useBringToLife(args: UseBringToLifeArgs = {}) {
  const { onUpgrade, onVideoGenerated, onAfterSuccess } = args;
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [progressPercentage, setProgressPercentage] = useState(0);

  const bringToLife = useCallback(
    async (input: BringToLifeInput) => {
      setIsGeneratingVideo(true);
      try {
        await runBringToLife(input, {
          onUpgrade,
          onVideoGenerated,
          onAfterSuccess,
          setProgress: (label, pct) => {
            setProgressLabel(label);
            setProgressPercentage(pct);
          },
        });
      } finally {
        setIsGeneratingVideo(false);
      }
    },
    [onUpgrade, onVideoGenerated, onAfterSuccess],
  );

  return { bringToLife, isGeneratingVideo, progressLabel, progressPercentage };
}
