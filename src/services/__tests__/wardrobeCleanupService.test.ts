import AsyncStorage from '@react-native-async-storage/async-storage';
import { selectCleanupCandidates, wardrobeCleanupService } from '../wardrobeCleanupService';
import { searchItemToWardrobeService } from '../searchItemToWardrobeService';
import { itemCategorizationService } from '../itemCategorizationService';

jest.mock('../searchItemToWardrobeService', () => ({
  searchItemToWardrobeService: { getWardrobeItems: jest.fn() },
}));
jest.mock('../itemCategorizationService', () => ({
  itemCategorizationService: { categorizeAndUpdateFashionItem: jest.fn() },
}));

const item = (overrides: Record<string, any>) => ({
  id: 'id-1',
  name: 'Black Crew Neck Tee',
  image_url: 'https://img/x.jpg',
  category_type: 'tops',
  gender_target: 'female',
  style_attributes: { categorization: { status: 'complete' } },
  ...overrides,
});

describe('selectCleanupCandidates', () => {
  it('picks junk-named items', () => {
    const items = [item({ id: 'a', name: 'IMG_7243-BAD168E0-6E15' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items missing a category', () => {
    const items = [item({ id: 'a', category_type: undefined }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items with unknown gender', () => {
    const items = [item({ id: 'a', gender_target: 'unknown' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('skips items with no image (vision needs one)', () => {
    const items = [item({ id: 'a', name: 'IMG_1', image_url: '', flat_lay_url: undefined })];
    expect(selectCleanupCandidates(items as any)).toEqual([]);
  });

  it('caps the batch at the provided limit', () => {
    const items = Array.from({ length: 40 }, (_, i) => item({ id: `a${i}`, gender_target: 'unknown' }));
    expect(selectCleanupCandidates(items as any, 30)).toHaveLength(30);
  });
});

describe('autoCleanupOnce', () => {
  const userId = 'user-1';
  const markerKey = `wardrobe_cleanup_done_${userId}`;

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('does not write the marker when another run is in progress', async () => {
    (wardrobeCleanupService as any).running = true;
    try {
      await wardrobeCleanupService.autoCleanupOnce(userId);
      expect(await AsyncStorage.getItem(markerKey)).toBeNull();
    } finally {
      (wardrobeCleanupService as any).running = false;
    }
  });

  it('increments the run counter instead of marking done when the fetch returns no items', async () => {
    (searchItemToWardrobeService.getWardrobeItems as jest.Mock).mockResolvedValue([]);

    await wardrobeCleanupService.autoCleanupOnce(userId);
    expect(await AsyncStorage.getItem(markerKey)).toBe('1');

    await wardrobeCleanupService.autoCleanupOnce(userId);
    expect(await AsyncStorage.getItem(markerKey)).toBe('2');

    await wardrobeCleanupService.autoCleanupOnce(userId);
    expect(await AsyncStorage.getItem(markerKey)).toBe('3');

    await wardrobeCleanupService.autoCleanupOnce(userId);
    expect(searchItemToWardrobeService.getWardrobeItems).toHaveBeenCalledTimes(3);
  });

  it('marks done after a clean finishing run', async () => {
    const items = [
      item({ id: 'a', name: 'IMG_7243-BAD168E0-6E15' }),
      item({ id: 'b' }),
      item({ id: 'c' }),
    ];
    (searchItemToWardrobeService.getWardrobeItems as jest.Mock).mockResolvedValue(items);
    (itemCategorizationService.categorizeAndUpdateFashionItem as jest.Mock).mockResolvedValue({
      categoryType: 'tops',
    });

    await wardrobeCleanupService.autoCleanupOnce(userId);
    expect(await AsyncStorage.getItem(markerKey)).toBe('3');
  });
});
