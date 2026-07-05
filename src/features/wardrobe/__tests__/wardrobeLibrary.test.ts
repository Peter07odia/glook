import {
  createEmptyWardrobeFilters,
  deriveVisibleWardrobeItems,
  getWardrobeFilterOptions,
  normalizeWardrobeItem,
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
});
