import fs from 'fs';
import path from 'path';

describe('TryOnResultModal photo/video switch', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'TryOnResultModal.tsx'), 'utf8');

  it('shows a Photo | Video switch whenever the current look has a video', () => {
    expect(source).toContain('testID="result-media-switch"');
    expect(source).toContain('{showChrome && canShowVideo && activeItemIsVideoSource && (');
    expect(source).toContain('accessibilityLabel="Show photo"');
    expect(source).toContain('accessibilityLabel="Show video"');
    expect(source).toContain('onPress={() => setShowVideo(false)}');
    expect(source).toContain('onPress={() => setShowVideo(true)}');
  });

  it('uses a dark pill that stays visible on the white video background', () => {
    expect(source).toMatch(/mediaSwitch: \{[^}]*backgroundColor: 'rgba\(17, 17, 17, 0\.72\)'/);
  });

  it('removes the white-on-white back-to-photo icon', () => {
    expect(source).not.toContain("style={[styles.closeButton, { left: 80 }]}");
  });

  it('plays the video without the system player controls', () => {
    expect(source).toContain('useNativeControls={false}');
    expect(source).toContain('shouldPlay={isActiveSlide}');
  });

  it('sizes the video to 9:16 on the photo background so there are no black bands', () => {
    expect(source).toMatch(/fullScreenVideo: \{[^}]*height: Math\.min\(height, \(width \* 16\) \/ 9\)/);
  });

  it('removes the extra play buttons that duplicated the switch', () => {
    expect(source).not.toContain('styles.videoIconBadge');
    expect(source).not.toContain('styles.videoPlayOverlay');
  });

  it('keeps swiping working while the video plays', () => {
    // The video renders inside its own slide instead of an overlay on top of the list.
    expect(source).not.toContain('styles.videoOverlay');
    // Each slide plays its own variation's video.
    expect(source).toContain('const playsVideo = showVideo && Boolean(item.videoUrl);');
    expect(source).toContain('source={{ uri: item.videoUrl as string }}');
    expect(source).toContain('extraData={`${showVideo}-${controlsHidden}-${activeItem?.key ?? \'\'}`}');
    // Up/down look swipes stay enabled in video mode.
    expect(source).toContain('.enabled(Boolean(onNavigateLook) && !isZoomed)');
  });

  it('hides every button on a tap of the photo or video, and shows them on the next tap', () => {
    expect(source).toContain('const showChrome = !isZoomed && !controlsHidden;');
    expect(source).toContain('onSingleTap={toggleControls}');
    expect(source).toContain('onPress={toggleControls}');
    // Every overlay (label, dots, counter, close, switch, menu, actions) uses showChrome.
    expect(source).not.toContain('{!isZoomed && ');
    expect((source.match(/\{showChrome && /g) || []).length).toBeGreaterThanOrEqual(7);
  });

  it('brings the buttons back when the viewer reopens', () => {
    expect(source).toMatch(/setShowVideo\(false\);\n    \}\n    setControlsHidden\(false\);/);
  });
});
