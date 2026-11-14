import { buildPlanThisDayInput, PLAN_THIS_DAY_CONTEXT } from '../planThisDay';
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
  it('plans an empty day against the other stored days of its calendar week', () => {
    const input = buildPlanThisDayInput({ base, date: '2026-11-19', days });
    expect(input.date).toBe('2026-11-19');
    expect(Object.keys(input.preservedOutfits ?? {}).sort()).toEqual(['2026-11-15', '2026-11-18', '2026-11-21']);
    expect(input.excludeSignatures).toEqual([]);
    expect(input.context).toBe(PLAN_THIS_DAY_CONTEXT);
    expect(input.mustIncludeItemIds).toBeUndefined();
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
