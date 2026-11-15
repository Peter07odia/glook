import { WARDROBE_SHADES, wardrobeShade } from '../../../constants/wardrobeColorPalette';
import { canonicalColor, createEmptyWardrobeFilters, deriveVisibleWardrobeItems, getWardrobeFilterOptions, normalizeWardrobeItem } from '../wardrobeLibrary';
import { normalizeWardrobeAttributes } from '../wardrobeItemDetails';

const item = (extra: Record<string, unknown>) => normalizeWardrobeItem({
  id: 'i', membership_id: 'm', is_favorite: false, name: 'Dress', image_url: 'https://x/a.jpg', ...extra,
} as never);

describe('wardrobe colour shades', () => {
  it('offers many shades, each with a known filter family (multicolour has none)', () => {
    expect(WARDROBE_SHADES.length).toBeGreaterThanOrEqual(30);
    for (const shade of WARDROBE_SHADES) {
      if (shade.value === 'multicolor') continue;
      expect(shade.family).toBe(canonicalColor(shade.value) ?? shade.family);
    }
  });

  it('keeps a picked shade such as navy', () => {
    expect(normalizeWardrobeAttributes({ colors: ['Navy', 'burgundy'] }).colors).toEqual(['navy', 'burgundy']);
  });

  it('filters a navy item under blue and lists blue, not navy', () => {
    const navy = item({ attribute_overrides: { colors: ['navy'] } });
    expect(getWardrobeFilterOptions([navy]).colors).toEqual(['blue']);
    const state = { category: 'all', query: '', sort: 'newest' as const, filters: { ...createEmptyWardrobeFilters(), colors: ['blue'] } };
    expect(deriveVisibleWardrobeItems([navy], state)).toHaveLength(1);
    expect(wardrobeShade('navy')?.label).toBe('Navy');
  });

  it('fills the colour from the shop listing, then from the photo read', () => {
    expect(item({ style_attributes: { categorization: { colors: { primary: 'black' } } } }).colors).toEqual(['black']);
    expect(item({ style_attributes: { categorization: { stylist: { colorFamily: 'purple' } } } }).colors).toEqual(['purple']);
    expect(item({ attribute_overrides: { colors: ['sage'] }, style_attributes: { categorization: { stylist: { colorFamily: 'purple' } } } }).colors).toEqual(['sage']);
  });
});
