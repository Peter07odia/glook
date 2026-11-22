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

  it('keeps try-on loading inside the existing image canvas and pauses it when changing tabs', () => {
    const source = getScreenSource();
    const canvas = source.slice(source.indexOf('{/* Avatar Canvas - Full Screen */}'), source.indexOf('{/* Floating Control Icons'));
    expect(canvas).toContain('<TryOnLoadingExperience');
    expect(canvas).toContain('frameStyle={styles.tryOnLoadingFrame}');
    expect(canvas).toContain('visible={isTryOnScreenFocused && (canvasActionLoading.session ? !canvasActionLoading.minimized : showTryOnLoadingModal)}');
    expect(source.match(/<TryOnLoadingExperience/g)).toHaveLength(1);
  });

  it('hides the bottom clothing tray while its items are shown with the loading status', () => {
    expect(getScreenSource()).toContain('isRightSidebarCollapsed && !isCanvasBusy && hasAnyOutfitItems(draftOutfit)');
  });

  it('observes long jobs in bounded polling windows instead of restarting generation', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain('const TRY_ON_RESULT_POLL_ATTEMPTS = 60');
    expect(screenSource).toContain(
      'virtualTryOnService.pollTryOnResult(result.tryonResultId, TRY_ON_RESULT_POLL_ATTEMPTS)'
    );
    expect(screenSource).not.toContain('pollTryOnResult(result.tryonResultId, 100)');
    expect(screenSource).toContain('waitForTryOnLoadingResult(');
    expect(screenSource).toContain('<TryOnLoadingExperience');
  });

  it('keeps coordinated sets when staging supplemental shoes or a coat over them', () => {
    const screenSource = getScreenSource();
    const applyItemBody = screenSource.slice(
      screenSource.indexOf('const applyItemToOutfit ='),
      screenSource.indexOf('  const removeCategoryFromOutfit =')
    );

    expect(screenSource).toContain("const SET_SUPPLEMENTAL_CATEGORIES = ['shoes', 'accessories', 'outerwear'];");
    expect(applyItemBody).toContain('outerwear: baseOutfit?.outerwear ?? null');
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
    expect(bringToLifeHookBlock).toContain('cancelBringToLife');
    expect(screenSource).toContain('const handleDismissCanvasVideoProgress = useCallback');
    expect(screenSource).toContain("canvasActionLoading.session?.kind === 'video') handleDismissCanvasVideoProgress()");
    expect(screenSource).toContain('onReady={handleCanvasVideoReady}');
    expect(screenSource).not.toContain('<View style={styles.canvasLoadingOverlay}>');
  });

  it('uses the same loading experience for scoped color, pose, location, and video operations', () => {
    const source = getScreenSource();
    for (const kind of ['color', 'pose', 'location', 'video']) expect(source).toContain(`startCanvasAction('${kind}'`);
    expect(source).toContain('canvasActionLoading.session ?? tryOnLoadingSession');
    expect(source.match(/<TryOnLoadingExperience/g)).toHaveLength(1);
  });

  it('lets the staged outfit tray scroll sideways when items run past the screen', () => {
    const screenSource = getScreenSource();
    const traySource = screenSource.slice(
      screenSource.indexOf('<View style={styles.selectedItemsContainer}>'),
      screenSource.indexOf('{/* Deep-link banner'),
    );

    expect(traySource).toContain('<ScrollView');
    expect(traySource).toContain('horizontal');
    expect(traySource).toContain('contentContainerStyle={styles.selectedItemsContent}');
  });
});
