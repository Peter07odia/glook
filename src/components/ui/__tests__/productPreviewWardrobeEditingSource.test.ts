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

  it('lets wardrobe edits pick a category from the shared wardrobe category list', () => {
    expect(source).toContain('CATEGORY</AppText>');
    expect(source).toContain('WARDROBE_CATEGORY_OPTIONS.map');
    expect(source).toContain('accessibilityLabel={`Category ${option.label}`}');
  });

  it('only sends a category the user changed', () => {
    expect(source).toContain('...(categoryChanged ? { category } : {})');
  });

  it('lets wardrobe edits toggle colour, season, and occasion tags and only sends changed tags', () => {
    expect(source).toContain("{ key: 'colors', label: 'COLOR'");
    expect(source).toContain("{ key: 'seasons', label: 'SEASON'");
    expect(source).toContain("{ key: 'occasions', label: 'OCCASION'");
    expect(source).toContain('toggleWardrobeAttribute(current.attributes, section.key, value)');
    expect(source).toContain('...(attributesChanged ? { attributes } : {})');
  });

  it('lets wardrobe edits set dressiness, warmth and who the item is made for, sending only changes', () => {
    expect(source).toContain("{ key: 'formality', label: 'DRESSINESS'");
    expect(source).toContain("{ key: 'warmth', label: 'WARMTH'");
    expect(source).toContain('STYLIST_LEVEL_LABELS[section.key].map');
    expect(source).toContain('MADE FOR</AppText>');
    expect(source).toContain('STYLIST_GENDER_LABELS.map');
    expect(source).toContain('changedStylistOverrides(originalDetails.stylist, stylist)');
    expect(source).toContain('...(stylistChanged ? { stylist: stylistChanges } : {})');
  });

  it('the wardrobe screen opens the editor with the resolved stylist values', () => {
    const screen = fs.readFileSync(path.join(__dirname, '..', '..', 'screens', 'WardrobeScreen.tsx'), 'utf8');
    expect(screen).toContain('stylist: stylistEditorDefaults(item.raw)');
  });

  it('offers brand suggestions while the brand field is focused', () => {
    expect(source).toContain('suggestBrands(detailsDraft.brand');
    expect(source).toContain('accessibilityLabel={`Use brand ${brandName}`}');
    expect(source).toContain('isEditingDetails && isBrandFocused');
  });
});
