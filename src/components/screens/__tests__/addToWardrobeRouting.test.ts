import fs from 'fs';
import path from 'path';

describe('add to wardrobe routing', () => {
  it('keeps Search add-to-wardrobe saves in the current results context', () => {
    const screenSource = fs.readFileSync(path.join(__dirname, '..', 'SearchScreen.tsx'), 'utf8');

    expect(screenSource).toContain('saveToWardrobe(searchResultItem)');
    expect(screenSource).toContain('Save in place — stay on the trending/search results');
    expect(screenSource).not.toContain("screen: 'Wardrobe'");
    expect(screenSource).not.toContain('highlightItemId: result.itemId');
  });

  it('keeps ProductPreviewModal hotspot wardrobe saves in the current context', () => {
    const modalSource = fs.readFileSync(path.join(__dirname, '..', '..', 'ui', 'ProductPreviewModal.tsx'), 'utf8');

    expect(modalSource).toContain('saveDiscoverSelection(preparation)');
    expect(modalSource).toContain('stay on the current');
    expect(modalSource).toContain('onClose();');
    expect(modalSource).not.toContain("screen: 'Wardrobe'");
    expect(modalSource).not.toContain('highlightItemId: result.itemId');
  });
});
