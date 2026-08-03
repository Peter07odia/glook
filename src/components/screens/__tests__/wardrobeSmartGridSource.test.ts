import fs from 'fs';
import path from 'path';

describe('WardrobeScreen Smart Grid integration', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeScreen.tsx'), 'utf8');

  it('uses the approved Smart Grid pieces', () => {
    expect(source).toContain('<WardrobeControls');
    expect(source).toContain('<WardrobeItemCard');
    expect(source).toContain('<WardrobeFilterSheet');
    expect(source).toContain('<WardrobeBulkActions');
    expect(source).toContain('numColumns={2}');
  });

  it('opens Add Item from the header instead of rendering an add tile', () => {
    expect(source).toContain('setAddFlowVisible(true)');
    expect(source).toContain('<WardrobeAddFlow');
    expect(source).not.toContain('AddItemCard');
    expect(source).not.toContain('style={styles.addItemTile}');
  });

  it('keeps bulk selection administrative and category changes user scoped', () => {
    expect(source).toContain('wardrobeBulkService.moveCategory');
    expect(source).toContain('<WardrobeBulkActions');
    expect(source).not.toContain('selectedItemForEdit');
    expect(source).not.toContain('<CategoryEditModal');
    expect(source).not.toContain('onOptionsPress=');
    expect(source).not.toContain('handleSelectedItemsTryOn');
    expect(source).not.toContain('handleBuildLook');
  });

  it('normalizes real wardrobe records and does not restore demo data', () => {
    expect(source).toContain('loadedItems.map(normalizeWardrobeItem)');
    expect(source).toContain('deriveVisibleWardrobeItems');
    expect(source).not.toContain('sampleWardrobeItems');
  });

  it('keeps refresh recoverable when wardrobe loading fails', () => {
    expect(source).toContain('setLoadError');
    expect(source).toContain('Unable to refresh your wardrobe');
    expect(source).toContain('onPress={onRefresh}');
  });

  it('does not show or auto-run the retired legacy wardrobe cleanup', () => {
    expect(source).not.toContain('Some items need names or categories cleaned up');
    expect(source).not.toContain('wardrobeCleanupService');
  });
});
