import {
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
  it('fits the whole video so the head and feet are never cropped', () => {
    expect(CANVAS_VIDEO_RESIZE_MODE).toBe('contain');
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

describe('per-variation canvas videos', () => {
  const { getPlayableCanvasVideoUrl: playable } = jest.requireActual('../canvasVideoPresentation') as typeof import('../canvasVideoPresentation');
  const variations = [
    { id: 'base-1', variation_type: 'base', image_url: 'https://i/base.png', video_url: 'https://v/base.mp4' },
    { id: 'scene-1', variation_type: 'scene', image_url: 'https://i/scene.png', video_url: 'https://v/scene.mp4' },
    { id: 'color-1', variation_type: 'color', image_url: 'https://i/red.png', video_url: null },
  ];
  const result = (activeImage: string) => ({
    result_image_url: activeImage,
    result_video_url: 'https://v/scene.mp4',
    processing_metadata: { video_variation_id: 'scene-1' },
    variations,
  });

  it('plays the video of the look on screen', () => {
    expect(playable(result('https://i/base.png'))).toBe('https://v/base.mp4');
    expect(playable(result('https://i/scene.png'))).toBe('https://v/scene.mp4');
  });

  it('shows no video for a look that has none yet', () => {
    expect(playable(result('https://i/red.png'))).toBeNull();
  });
});
