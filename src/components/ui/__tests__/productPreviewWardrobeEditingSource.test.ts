import fs from 'fs';
import path from 'path';

describe('ProductPreviewModal wardrobe editing contract', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'ProductPreviewModal.tsx'), 'utf8');

  it('gates inline editing behind the wardrobe source and update callback', () => {
    expect(source).toContain("product.source === 'wardrobe'");
    expect(source).toContain('onUpdateDetails');
    expect(source).toContain('Edit details');
  });

  it('displays personal wardrobe brands without running catalog brand inference', () => {
    expect(source).toContain("product.source === 'wardrobe'\n      ? (product.brand?.trim() || 'Unknown Brand')");
  });

  it('uses the shared brand extractor instead of a modal-local brand list', () => {
    expect(source).toContain("import { extractBrandFromText } from '../../services/brandExtraction';");
    expect(source).not.toContain('const knownBrands = [');
  });

  it('provides inline fields, dirty-close protection, and edit-mode footer actions', () => {
    expect(source).toContain('accessibilityLabel="Product name"');
    expect(source).toContain('accessibilityLabel="Brand name"');
    expect(source).toContain('Discard changes?');
    expect(source).toContain('Save details');
    expect(source).toContain('Cancel');
  });

  it('does not expose category editing in the product modal', () => {
    expect(source).not.toContain('Change Category');
  });
});
