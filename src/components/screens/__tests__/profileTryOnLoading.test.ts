import fs from 'fs';
import path from 'path';

describe('ProfileScreen try-on loading performance', () => {
  const getProfileSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'ProfileScreen.tsx'), 'utf8');
  const getTryOnServiceSource = () =>
    fs.readFileSync(path.join(__dirname, '..', '..', '..', 'services', 'virtualTryOnService.ts'), 'utf8');

  it('does not run raw try-on cleanup before rendering profile results', () => {
    const screenSource = getProfileSource();
    const loadTryOnBody = screenSource.slice(
      screenSource.indexOf('const loadTryOnResults = useCallback(async () => {'),
      screenSource.indexOf('  // Load liked items from favorites')
    );

    expect(loadTryOnBody).toContain('const groupedResults = await virtualTryOnService.getProfileTryOnResults();');
    expect(loadTryOnBody).not.toContain('const rawResults = await virtualTryOnService.getTryOnResults();');
    expect(loadTryOnBody).not.toContain('await cleanupTryOnDatabase(rawResults);');
  });

  it('defers selected-result refresh until after the modal transition', () => {
    const screenSource = getProfileSource();

    expect(screenSource).toContain('InteractionManager');
    expect(screenSource).toContain('InteractionManager.runAfterInteractions');
  });

  it('does not block profile gallery rendering on per-result base variation checks', () => {
    const serviceSource = getTryOnServiceSource();
    const helperBody = serviceSource.slice(
      serviceSource.indexOf('private async getEnrichedTryOnResultsForUser'),
      serviceSource.indexOf('  private resolveSessionRootId')
    );

    expect(helperBody).not.toContain('await Promise.all(baseResults.map(result => this.ensureBaseVariation');
  });

  it('synthesizes a base variation from completed result rows while stored variation rows catch up', () => {
    const serviceSource = getTryOnServiceSource();
    const enrichBody = serviceSource.slice(
      serviceSource.indexOf('private async enrichResultsWithVariations'),
      serviceSource.indexOf('  private async getEnrichedTryOnResultsForUser')
    );

    expect(enrichBody).toContain('!hasBaseVariation && result.result_image_url');
    expect(enrichBody).toContain('id: `base-${result.id}`');
    expect(enrichBody).toContain('synthetic: true');
  });

  it('reads try-on item names from wrapped clothing_item_data items arrays', () => {
    const screenSource = getProfileSource();
    const nameBody = screenSource.slice(
      screenSource.indexOf('const generateTryOnResultName = useCallback'),
      screenSource.indexOf('  // Helper function to generate name for a single clothing item')
    );

    expect(nameBody).toContain('Array.isArray((clothingData as any).items)');
    expect(nameBody).toContain('return generateSingleItemName(items[0]);');
  });

  it('left-fills incomplete profile grid rows instead of spacing two cells apart', () => {
    const screenSource = getProfileSource();
    const gridRowBody = screenSource.slice(
      screenSource.indexOf('  gridRow: {'),
      screenSource.indexOf('  gridSeparator: {')
    );

    expect(gridRowBody).toContain("justifyContent: 'flex-start'");
    expect(gridRowBody).not.toContain("justifyContent: 'space-between'");
    expect(screenSource).toContain('const PROFILE_GRID_COLUMNS = 3;');
    expect(screenSource).toContain('index % PROFILE_GRID_COLUMNS === PROFILE_GRID_COLUMNS - 1');
    expect(screenSource).toContain('styles.gridItemSpacing');
  });
});
