import fs from 'fs';
import path from 'path';

describe('VirtualChangingRoomScreen try-on processing overlay', () => {
  const getScreenSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'VirtualChangingRoomScreen.tsx'), 'utf8');

  it('does not render leading typing dots before the processing message', () => {
    const screenSource = getScreenSource();

    expect(screenSource).not.toContain('styles.tryOnTypingDotsRow');
    expect(screenSource).not.toContain('styles.tryOnTypingDot');
  });

  it('does not keep the foreground try-on modal polling for more than one minute', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain('const TRY_ON_RESULT_POLL_ATTEMPTS = 60');
    expect(screenSource).toContain(
      'virtualTryOnService.pollTryOnResult(result.tryonResultId, TRY_ON_RESULT_POLL_ATTEMPTS)'
    );
    expect(screenSource).not.toContain('pollTryOnResult(result.tryonResultId, 100)');
  });

  it('keeps coordinated sets when staging supplemental shoes', () => {
    const screenSource = getScreenSource();
    const applyItemBody = screenSource.slice(
      screenSource.indexOf('const applyItemToOutfit ='),
      screenSource.indexOf('  const removeCategoryFromOutfit =')
    );

    expect(screenSource).toContain("const SET_SUPPLEMENTAL_CATEGORIES = ['shoes', 'accessories'];");
    expect(applyItemBody).toContain('SET_SUPPLEMENTAL_CATEGORIES.includes(normalizedCategory)');
    expect(applyItemBody).toContain('shoes: baseOutfit?.shoes ?? null');
    expect(applyItemBody).not.toContain('\n    next.outfit_set = null;\n    if (normalizedCategory ===');
  });

  it('lets users dismiss foreground video generation progress without blocking notification completion', () => {
    const screenSource = getScreenSource();
    const bringToLifeHookBlock = screenSource.slice(
      screenSource.indexOf('const {'),
      screenSource.indexOf('  const handleCanvasBringToLife =')
    );
    const loadingOverlayBlock = screenSource.slice(
      screenSource.indexOf('{(isGeneratingVariation || variationStatus || isCanvasVideoLoading) && ('),
      screenSource.indexOf('                  </BlurView>', screenSource.indexOf('{(isGeneratingVariation || variationStatus || isCanvasVideoLoading) && ('))
    );

    expect(bringToLifeHookBlock).toContain('cancelBringToLife');
    expect(screenSource).toContain('const handleDismissCanvasVideoProgress = useCallback');
    expect(loadingOverlayBlock).toContain('accessibilityLabel="Dismiss video progress"');
    expect(loadingOverlayBlock).toContain('isCanvasVideoLoading &&');
    expect(loadingOverlayBlock).toContain('We will notify you when it is ready.');
  });
});
