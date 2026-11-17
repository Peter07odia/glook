import { loadPlannerBase, type PlannerBaseDeps } from '../loadPlannerBase';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { PlannedDay } from '../../planner/types';

const saved = (id: string, gender_target: string, name = id): SavedWardrobeItem =>
  ({
    id,
    name,
    membership_id: `m-${id}`,
    is_favorite: false,
    image_url: 'img.jpg',
    source_type: 'user_upload',
    category_type: 'tops',
    gender_target,
  }) as SavedWardrobeItem;

const plannerDays: Record<string, PlannedDay> = {
  '2026-11-10': {
    date: '2026-11-10',
    outfit: {
      name: 'Worn look',
      items: [{ id: 'x', name: 'Tee', source: 'wardrobe', wardrobeItemId: 'u1', category: 'tops' }],
      createdAt: 1,
      wornStatus: 'worn',
    } as PlannedDay['outfit'],
  },
};

const deps = (over: Partial<PlannerBaseDeps> = {}): PlannerBaseDeps => ({
  getWeeklyForecast: async () => ({
    location: 'Town',
    fetchedAt: 1,
    days: [{ date: '2026-11-16', tempHighF: 60, tempLowF: 44, chanceOfRain: 10, condition: 'Clear' }] as never,
  }),
  getWardrobeItems: async () => [saved('m1', 'male'), saved('f1', 'female'), saved('u1', 'unisex')],
  getPlannerDays: () => plannerDays,
  getTasteProfile: () => 'likes blue',
  now: () => new Date(2026, 10, 13, 12),
  ...over,
});

describe('loadPlannerBase', () => {
  it('builds wardrobe, forecast, gender, prefs and taste text', async () => {
    const { weeklyForecast, plannerDays: days, base } = await loadPlannerBase(
      'user-1',
      { gender: 'female', styles: ['minimalist'], favoriteColors: ['navy'] },
      deps(),
    );
    expect(weeklyForecast?.location).toBe('Town');
    expect(days).toBe(plannerDays);
    expect(base.userGender).toBe('female');
    expect(base.wardrobeItems.map(i => i.id)).toEqual(['f1', 'u1']);
    expect(base.forecastByDate).toEqual({
      '2026-11-16': { tempHighF: 60, tempLowF: 44, chanceOfRain: 10, condition: 'Clear' },
    });
    expect(base.prefs.favoriteColors).toEqual(['blue']);
    expect(base.preferenceText).toBe('likes blue');
  });

  it('plans without a forecast when the weather lookup fails', async () => {
    const { weeklyForecast, base } = await loadPlannerBase(
      'user-1',
      null,
      deps({ getWeeklyForecast: async () => { throw new Error('offline'); } }),
    );
    expect(weeklyForecast).toBeNull();
    expect(base.forecastByDate).toEqual({});
    expect(base.userGender).toBeNull();
  });

  it('fails when the wardrobe cannot load', async () => {
    await expect(
      loadPlannerBase('user-1', null, deps({ getWardrobeItems: async () => { throw new Error('down'); } })),
    ).rejects.toThrow('down');
  });
});

describe('confirmed signature style in planning', () => {
  it('reuses confirmed directions and comfort notes alongside existing preferences', async () => {
    const { base } = await loadPlannerBase('user-1', { gender: 'female', styles: ['casual'], favoriteColors: ['navy'] }, deps({
      getSignatureStyle: async () => ({ version: 1, goal: 'Polished without feeling formal', lifestyle: 'Work', comfort: 'No tight tops', palette: 'Earth tones', preferredStyles: ['minimalist'], feedback: [], updatedAt: '2026-11-16' }),
    }));
    expect(base.prefs.preferredStyles).toEqual(['minimalist']);
    expect(base.prefs.favoriteColors).toEqual(['blue']);
    expect(base.preferenceText).toContain('likes blue');
    expect(base.preferenceText).toContain('No tight tops');
  });
  it('keeps existing preferences when signature style is unavailable', async () => {
    const { base } = await loadPlannerBase('user-1', { styles: ['casual'] }, deps({ getSignatureStyle: async () => { throw new Error('offline'); } }));
    expect(base.prefs.preferredStyles).toEqual(['casual']);
    expect(base.preferenceText).toBe('likes blue');
  });
});
