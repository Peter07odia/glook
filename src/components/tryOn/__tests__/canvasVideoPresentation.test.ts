import {
  CANVAS_VIDEO_CONTENT_SCALE,
  CANVAS_VIDEO_RESIZE_MODE,
  getPlayableCanvasVideoUrl,
  mergeRefreshedCanvasVideoResult,
} from '../canvasVideoPresentation';

const result = (overrides: Record<string, unknown> = {}) => ({
  id: 'result-1',
  result_image_url: 'https://images/base.png',
  result_video_url: 'https://videos/look.mp4',
  processing_metadata: {},
  variations: [],
  ...overrides,
});

describe('canvas video presentation', () => {
  it('fills the canvas instead of letterboxing the video', () => {
    expect(CANVAS_VIDEO_RESIZE_MODE).toBe('cover');
    expect(CANVAS_VIDEO_CONTENT_SCALE).toBeGreaterThan(1.1);
  });

  it('plays a video when its selected source URL is active on the canvas', () => {
    expect(getPlayableCanvasVideoUrl(result({
      result_image_url: 'https://images/pose.png',
      processing_metadata: {
        video_variation_id: 'variation-1',
        video_variation_image_url: 'https://images/pose.png',
      },
    }))).toBe('https://videos/look.mp4');
  });

  it('plays a variation video when the active image resolves to its variation id', () => {
    expect(getPlayableCanvasVideoUrl(result({
      result_image_url: 'https://images/pose.png',
      processing_metadata: { video_variation_id: 'variation-1' },
      variations: [{ id: 'variation-1', image_url: 'https://images/pose.png' }],
    }))).toBe('https://videos/look.mp4');
  });

  it('does not play a video generated for another variation', () => {
    expect(getPlayableCanvasVideoUrl(result({
      result_image_url: 'https://images/scene.png',
      processing_metadata: {
        video_variation_id: 'variation-1',
        video_variation_image_url: 'https://images/pose.png',
      },
      variations: [{ id: 'variation-2', image_url: 'https://images/scene.png' }],
    }))).toBeNull();
  });

  it('does not play without a usable video URL', () => {
    expect(getPlayableCanvasVideoUrl(result({ result_video_url: null }))).toBeNull();
  });

  it('supports legacy base videos only when no variation source metadata exists', () => {
    expect(getPlayableCanvasVideoUrl(result())).toBe('https://videos/look.mp4');
  });

  it('preserves the locally active source while applying refreshed video metadata', () => {
    expect(mergeRefreshedCanvasVideoResult(
      result({ result_image_url: 'https://images/pose.png' }),
      result({
        result_image_url: 'https://images/base.png',
        result_video_url: 'https://videos/new.mp4',
        processing_metadata: { video_variation_image_url: 'https://images/pose.png' },
      }),
    )).toEqual(expect.objectContaining({
      result_image_url: 'https://images/pose.png',
      result_video_url: 'https://videos/new.mp4',
    }));
  });
});
