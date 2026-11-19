import { getVariationVideoUrl } from '../../services/videoGenerationRequest';

type CanvasVariation = {
  id?: string | null;
  image_url?: string | null;
  variation_type?: string | null;
  video_url?: string | null;
  metadata?: Record<string, unknown> | null;
};

type CanvasVideoResult = {
  result_image_url?: string | null;
  result_video_url?: string | null;
  processing_metadata?: Record<string, unknown> | null;
  variations?: CanvasVariation[] | null;
};

export const CANVAS_VIDEO_RESIZE_MODE = 'contain' as const;

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

export const getPlayableCanvasVideoUrl = (result: CanvasVideoResult | null | undefined): string | null => {
  // Each variation has its own video: play the one for the look on screen.
  const activeLookUrl = nonEmptyString(result?.result_image_url);
  const activeLook = activeLookUrl
    ? result?.variations?.find(variation => nonEmptyString(variation.image_url) === activeLookUrl)
    : undefined;
  if (activeLook) return getVariationVideoUrl(result, activeLook);

  const videoUrl = nonEmptyString(result?.result_video_url);
  if (!videoUrl) return null;

  const metadata = result?.processing_metadata ?? {};
  const videoVariationId = nonEmptyString(metadata.video_variation_id);
  const videoSourceUrl = nonEmptyString(metadata.video_variation_image_url);

  if (!videoVariationId && !videoSourceUrl) return videoUrl;

  const activeImageUrl = nonEmptyString(result?.result_image_url);
  if (!activeImageUrl) return null;
  if (videoSourceUrl && activeImageUrl === videoSourceUrl) return videoUrl;

  if (videoVariationId) {
    const activeVariation = result?.variations?.find(
      variation => nonEmptyString(variation.image_url) === activeImageUrl,
    );
    if (nonEmptyString(activeVariation?.id) === videoVariationId) return videoUrl;
  }

  return null;
};

export const mergeRefreshedCanvasVideoResult = <T extends CanvasVideoResult>(
  current: T,
  refreshed: T,
): T => ({
  ...refreshed,
  result_image_url: current.result_image_url ?? refreshed.result_image_url,
});
