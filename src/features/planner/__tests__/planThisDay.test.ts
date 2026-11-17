import { buildPlanThisDayInput, PLAN_THIS_DAY_CONTEXT } from '../planThisDay';
import { planDay } from '../../stylist/engine/planWeek';
import { getFixtureWardrobe } from '../../stylist/__evals__/fixtures/wardrobes';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { OutfitItem, PlannedDay, PlannedOutfit, WardrobeCategory } from '../types';

const item = (id: string, category: WardrobeCategory): OutfitItem => ({
  id,
  name: id,
  source: 'wardrobe',
  wardrobeItemId: id,
  category,
});
const outfit = (...items: OutfitItem[]): PlannedOutfit => ({ name: 'look', items, createdAt: 1 });
const day = (date: string, o?: PlannedOutfit): PlannedDay => ({ date, ...(o ? { outfit: o } : {}) });

const base = {
  wardrobeItems: [],
  userGender: null,
  forecastByDate: {},
  prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() },
  preferenceText: null,
};

// 2026-11-18 is a Wednesday: its calendar week runs Sun 11-15 to Sat 11-21.
const days: Record<string, PlannedDay> = {
  '2026-11-14': day('2026-11-14', outfit(item('t-sat-before', 'tops'))),
  '2026-11-15': day('2026-11-15', outfit(item('t-sun', 'tops'), item('b-sun', 'bottoms'))),
  '2026-11-17': day('2026-11-17', { name: 'empty', items: [], createdAt: 1 }),
  '2026-11-18': day('2026-11-18', outfit(item('t-wed', 'tops'), item('b-wed', 'bottoms'))),
  '2026-11-21': day('2026-11-21', outfit(item('t-sat', 'tops'), item('b-sat', 'bottoms'))),
  '2026-11-22': day('2026-11-22', outfit(item('t-next', 'tops'))),
};

describe('buildPlanThisDayInput', () => {
  it('plans an empty day against the stored days from 3 days before to 3 days after', () => {
    const input = buildPlanThisDayInput({ base, date: '2026-11-19', days });
    expect(input.date).toBe('2026-11-19');
    // 11-16 to 11-22; 11-17 has no items and 11-19 is the target.
    expect(Object.keys(input.preservedOutfits ?? {}).sort()).toEqual(['2026-11-18', '2026-11-21', '2026-11-22']);
    expect(input.excludeSignatures).toEqual([]);
    expect(input.context).toBe(PLAN_THIS_DAY_CONTEXT);
    expect(input.mustIncludeItemIds).toBeUndefined();
  });

  it('plans the day for what the user said it is for', () => {
    const context = { events: [{ type: 'date-night' as const, days: ['thu' as const] }], travel: [], special: [], noWork: true };
    const input = buildPlanThisDayInput({ base, date: '2026-11-19', days, context });
    expect(input.context).toBe(context);
  });

  it('passes pieces the day must be built around, even with no look on screen', () => {
    const input = buildPlanThisDayInput({ base, date: '2026-11-19', days, mustIncludeItemIds: ['red-maxi', 'shearling'] });
    expect(input.mustIncludeItemIds).toEqual(['red-maxi', 'shearling']);
  });

  it('excludes the shown look (saved or draft) and passes kept pieces', () => {
    const draft = outfit(item('t-draft', 'tops'), item('b-draft', 'bottoms'));
    const input = buildPlanThisDayInput({
      base,
      date: '2026-11-18',
      days,
      current: draft,
      keptItemIds: ['b-draft', 'b-wed'],
    });
    expect(input.preservedOutfits).not.toHaveProperty('2026-11-18');
    expect(input.excludeSignatures).toEqual(['b-draft|t-draft']);
    expect(input.mustIncludeItemIds).toEqual(['b-draft']);
  });
});

describe('buildPlanThisDayInput rotation window', () => {
  const w = getFixtureWardrobe('female-full');
  const wardrobe = w.items.map(i => ({
    ...i,
    style_attributes: {
      ...i.style_attributes,
      categorization: { ...i.style_attributes?.categorization, stylist: { ...w.truth.get(i.id)!.attrs, confidence: 1 } },
    },
  })) as SavedWardrobeItem[];
  const realBase = { ...base, wardrobeItems: wardrobe, userGender: w.userGender };

  it('a saved Thursday-to-Wednesday chat week: re-planning Saturday respects the caps against Monday and Tuesday', async () => {
    // Plan Saturday once to learn which top it would pick, then wear that top on Monday and Tuesday.
    const saturday = '2026-11-14';
    const first = await planDay(buildPlanThisDayInput({ base: realBase, date: saturday, days: {} }));
    const top = first.outfit.items.find(i => i.category === 'tops' || i.category === 'dresses');
    expect(top).toBeDefined();
    const worn = (date: string): PlannedDay => day(date, outfit({ ...top!, id: `${top!.id}-${date}` }));
    const week: Record<string, PlannedDay> = {
      '2026-11-12': day('2026-11-12'),
      '2026-11-16': worn('2026-11-16'),
      '2026-11-17': worn('2026-11-17'),
      '2026-11-18': day('2026-11-18'),
    };
    const input = buildPlanThisDayInput({ base: realBase, date: saturday, days: week });
    expect(Object.keys(input.preservedOutfits ?? {}).sort()).toEqual(['2026-11-16', '2026-11-17']);
    const replanned = await planDay(input);
    expect(replanned.outfit.items.map(i => i.wardrobeItemId)).not.toContain(top!.wardrobeItemId);
  });
});
