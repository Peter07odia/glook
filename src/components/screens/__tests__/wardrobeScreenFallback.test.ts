import fs from 'fs';
import path from 'path';

describe('WardrobeScreen item source', () => {
  const getScreenSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'WardrobeScreen.tsx'), 'utf8');

  it('renders actual wardrobe items only and does not fall back to old sample items', () => {
    const screenSource = getScreenSource();

    expect(screenSource).not.toContain('sampleWardrobeItems');
    expect(screenSource).not.toContain('Classic White T-Shirt');
    expect(screenSource).not.toContain('Blue Denim Jeans');
    expect(screenSource).not.toContain('Black Leather Jacket');
    expect(screenSource).toContain('loadedItems.map(normalizeWardrobeItem)');
    expect(screenSource).toContain('deriveVisibleWardrobeItems');
  });

  it('connects personal detail updates to the wardrobe product modal', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain('wardrobeItemDetailsService.updateDetails');
    expect(screenSource).toContain('applyWardrobeDetailsUpdate');
    expect(screenSource).toContain('onUpdateDetails={handleUpdateItemDetails}');
  });
});
