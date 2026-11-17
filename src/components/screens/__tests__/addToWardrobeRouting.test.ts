import fs from 'fs';
import path from 'path';

describe('add to wardrobe routing', () => {
  it('keeps Discover saves on the feed and confirms the result with a toast', () => {
    const screenSource = fs.readFileSync(path.join(__dirname, '..', 'DiscoverScreen.tsx'), 'utf8');
    const handlerSource = screenSource.slice(
      screenSource.indexOf('const handleAddToWardrobePress'),
      screenSource.indexOf('const openSearchModal'),
    );

    expect(handlerSource).toContain('searchItemToWardrobeService.saveToWardrobe');
    expect(handlerSource).toContain('setPreviewProduct(null)');
    expect(handlerSource).toContain('✓ added to wardrobe.');
    expect(handlerSource).toContain('showToast');
    expect(handlerSource).not.toContain('.navigate(');
    expect(handlerSource).not.toContain("screen: 'Wardrobe'");
    expect(screenSource).toContain('<Toast');
  });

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
