type CanvasVariation = {
  id?: string | null;
  image_url?: string | null;
};

type CanvasVideoResult = {
  result_image_url?: string | null;
  result_video_url?: string | null;
  processing_metadata?: Record<string, unknown> | null;
  variations?: CanvasVariation[] | null;
};

export const CANVAS_VIDEO_RESIZE_MODE = 'cover' as const;
export const CANVAS_VIDEO_CONTENT_SCALE = 1.13;

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

export const getPlayableCanvasVideoUrl = (result: CanvasVideoResult | null | undefined): string | null => {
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
