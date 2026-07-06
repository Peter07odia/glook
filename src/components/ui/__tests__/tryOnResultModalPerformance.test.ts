import fs from 'fs';
import path from 'path';

describe('TryOnResultModal gallery performance', () => {
  const modalSource = fs.readFileSync(
    path.join(__dirname, '..', 'TryOnResultModal.tsx'),
    'utf8'
  );

  it('paints one full-screen image first but mounts neighbors for mid-swipe reveal', () => {
    // First paint stays a single image; the wider window/batch lets the
    // adjacent slide mount (and start loading) before the user swipes.
    expect(modalSource).toContain('initialNumToRender={1}');
    expect(modalSource).toContain('maxToRenderPerBatch={2}');
    expect(modalSource).toContain('windowSize={3}');
  });

  it('warms the image cache so swipes land on already-loaded slides', () => {
    expect(modalSource).toContain('ExpoImage.prefetch');
    expect(modalSource).toContain('placeholderUri={toThumbnailUrl(item.imageUrl, 300, 400)}');
  });
});
