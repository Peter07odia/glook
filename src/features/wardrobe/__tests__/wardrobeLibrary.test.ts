import {
  createEmptyWardrobeFilters,
  deriveVisibleWardrobeItems,
  getWardrobeFilterOptions,
  normalizeWardrobeItem,
  applyWardrobeDetailsUpdate,
  type WardrobeItemViewModel,
} from '../wardrobeLibrary';

const items: WardrobeItemViewModel[] = [
  {
    id: '1', membershipId: 'm1', name: 'Black Ribbed Tee', brand: 'Glook',
    imageUri: 'tee.png', originalImageUri: 'tee.png', flatLayImageUri: null,
    flatLayStatus: null, safetyStatus: null, sourceType: 'user_upload',
    category: 'tops', colors: ['black'], seasons: ['fall', 'winter'],
    occasions: ['casual'], createdAt: '2026-07-05T12:00:00.000Z',
    isFavorite: true, raw: {} as any,
  },
  {
    id: '2', membershipId: 'm2', name: 'Blue Office Trouser', brand: 'North',
    imageUri: 'trouser.png', originalImageUri: 'trouser.png', flatLayImageUri: null,
    flatLayStatus: null, safetyStatus: null, sourceType: 'search',
    category: 'bottoms', colors: ['blue'], seasons: ['spring'],
    occasions: ['work'], createdAt: '2026-07-01T12:00:00.000Z',
    isFavorite: false, raw: {} as any,
  },
];

describe('wardrobeLibrary', () => {
  it('normalizes AI metadata without inventing missing tags', () => {
    const result = normalizeWardrobeItem({
      id: '1',
      membership_id: 'm1',
      name: 'Tee',
      image_url: 'tee.png',
      source_type: 'user_upload',
      category_type: 'tops',
      is_favorite: false,
      ai_analysis: {
        colors: { primary: 'Black' },
        seasons: ['fall'],
        occasions: ['casual'],
      },
    } as any);

    expect(result.colors).toEqual(['black']);
    expect(result.seasons).toEqual(['fall']);
    expect(result.occasions).toEqual(['casual']);
    expect(result.brand).toBe('Unknown Brand');
  });

  it('collapses noisy colors into basic families and drops unknown descriptions', () => {
    const result = normalizeWardrobeItem({
      id: 'colors',
      membership_id: 'm-colors',
      name: 'Color test',
      image_url: 'item.png',
      source_type: 'search',
      category_type: 'tops',
      is_favorite: false,
      ai_analysis: {
        colors: {
          primary: 'Light Blue',
          secondary: 'Wheat',
          accents: ['Silver (zipper and pocket trim)', 'Gum', 'Navy'],
        },
      },
    } as any);

    expect(result.colors).toEqual(['blue', 'beige', 'metallic']);
  });

  it('collapses occasion variants into practical groups', () => {
    const result = normalizeWardrobeItem({
      id: 'occasions',
      membership_id: 'm-occasions',
      name: 'Occasion test',
      image_url: 'item.png',
      source_type: 'search',
      category_type: 'tops',
      is_favorite: false,
      ai_analysis: {
        occasions: ['Daily', 'Streetwear', 'Business', 'Wedding', 'Vacation', 'Date'],
      },
    } as any);

    expect(result.occasions).toEqual(['casual', 'work', 'formal', 'travel', 'party']);
  });

  it('filters a navy item through the blue family', () => {
    const navyItem = normalizeWardrobeItem({
      id: 'navy',
      membership_id: 'm-navy',
      name: 'Navy jacket',
      image_url: 'item.png',
      source_type: 'search',
      category_type: 'outerwear',
      is_favorite: false,
      ai_analysis: { colors: { primary: 'Navy' } },
    } as any);
    const filters = { ...createEmptyWardrobeFilters(), colors: ['blue'] };

    expect(deriveVisibleWardrobeItems([navyItem], {
      query: '', category: 'all', filters, sort: 'newest',
    }).map(item => item.id)).toEqual(['navy']);
  });

  it('uses the prepared image for uploads and original image for search items', () => {
    const upload = normalizeWardrobeItem({
      id: '1', membership_id: 'm1', name: 'Upload', image_url: 'original.png',
      flat_lay_url: 'flat.png', source_type: 'user_upload', is_favorite: false,
    } as any);
    const search = normalizeWardrobeItem({
      id: '2', membership_id: 'm2', name: 'Search', image_url: 'original.png',
      flat_lay_url: 'flat.png', source_type: 'search', is_favorite: false,
    } as any);

    expect(upload.imageUri).toBe('flat.png');
    expect(search.imageUri).toBe('original.png');
  });

  it('normalizes footwear to the visible shoes category', () => {
    const result = normalizeWardrobeItem({
      id: '1', membership_id: 'm1', name: 'Loafer', image_url: 'shoe.png',
      source_type: 'search', category_type: 'footwear', is_favorite: false,
    } as any);

    expect(result.category).toBe('shoes');
  });

  it('combines search, quick category, and filter groups', () => {
    const filters = {
      ...createEmptyWardrobeFilters(),
      colors: ['black'],
      seasons: ['winter'],
    };

    expect(deriveVisibleWardrobeItems(items, {
      query: 'glook', category: 'tops', filters, sort: 'newest',
    }).map(item => item.id)).toEqual(['1']);
  });

  it('uses OR within one filter group', () => {
    const filters = { ...createEmptyWardrobeFilters(), colors: ['black', 'blue'] };

    expect(deriveVisibleWardrobeItems(items, {
      query: '', category: 'all', filters, sort: 'a-z',
    }).map(item => item.id)).toEqual(['1', '2']);
  });

  it('applies the detailed category filter independently of the quick category', () => {
    const filters = { ...createEmptyWardrobeFilters(), categories: ['bottoms'] };

    expect(deriveVisibleWardrobeItems(items, {
      query: '', category: 'all', filters, sort: 'newest',
    }).map(item => item.id)).toEqual(['2']);
  });

  it('sorts newest, oldest, and a-z without mutating the source list', () => {
    const filters = createEmptyWardrobeFilters();

    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'newest' }).map(item => item.id)).toEqual(['1', '2']);
    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'oldest' }).map(item => item.id)).toEqual(['2', '1']);
    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'a-z' }).map(item => item.id)).toEqual(['1', '2']);
    expect(items.map(item => item.id)).toEqual(['1', '2']);
  });

  it('builds sorted, deduplicated filter options from real metadata', () => {
    expect(getWardrobeFilterOptions(items)).toEqual({
      categories: ['bottoms', 'tops'],
      colors: ['black', 'blue'],
      brands: ['Glook', 'North'],
      seasons: ['fall', 'spring', 'winter'],
      occasions: ['casual', 'work'],
    });
  });

  it('applies saved details immediately to display, search, filters, and raw data', () => {
    const updated = applyWardrobeDetailsUpdate(items[0], {
      title: 'Red Ruched Maxi Dress',
      brand: null,
    });

    expect(updated.name).toBe('Red Ruched Maxi Dress');
    expect(updated.brand).toBe('Unknown Brand');
    expect(updated.raw).toEqual(expect.objectContaining({
      name: 'Red Ruched Maxi Dress',
      brand: '',
      name_override: 'Red Ruched Maxi Dress',
      brand_override: '',
    }));
    expect(deriveVisibleWardrobeItems([updated], {
      query: 'maxi', category: 'all', filters: createEmptyWardrobeFilters(), sort: 'newest',
    })).toHaveLength(1);
    expect(getWardrobeFilterOptions([updated]).brands).toEqual([]);
  });
});
