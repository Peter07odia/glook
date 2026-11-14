import { buildRegenerateInput } from '../../stylist/buildRegenerateInput';
import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../../planner/types';

const item = (id: string, category: WardrobeCategory, wardrobeItemId?: string): OutfitItem => ({
  id,
  name: id,
  source: 'wardrobe',
  category,
  ...(wardrobeItemId ? { wardrobeItemId } : {}),
});

const outfit = (name: string, items: OutfitItem[]): PlannedOutfit => ({ name, items, createdAt: 1 });

const DATES = [
  '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22',
];

// Inserted out of order so the helper has to sort.
const outfits: Record<string, PlannedOutfit> = Object.fromEntries(
  [...DATES].reverse().map(date => [date, outfit(`look ${date}`, [item(`top-${date}`, 'tops')])]),
);
outfits['2026-11-18'] = outfit('Wednesday look', [
  item('zz-top', 'tops'),
  item('suggestion-row', 'bottoms', 'aa-bottoms'),
  item('loafers', 'footwear'),
  item('bag', 'accessories'),
]);

const base = {
  wardrobeItems: [],
  userGender: 'female' as const,
  context: { dressCode: 'casual' as const, events: [], travel: [], special: [] },
  forecastByDate: {},
  prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() },
  preferenceText: 'likes blue',
};

describe('buildRegenerateInput', () => {
  const input = buildRegenerateInput({ date: '2026-11-18', outfits, base });

  it('targets the date and leaves it out of preservedOutfits', () => {
    expect(input.date).toBe('2026-11-18');
    expect(input.preservedOutfits).not.toHaveProperty('2026-11-18');
  });

  it('preserves the other six days unchanged', () => {
    const others = DATES.filter(d => d !== '2026-11-18');
    expect(Object.keys(input.preservedOutfits ?? {}).sort()).toEqual(others);
    for (const date of others) expect(input.preservedOutfits?.[date]).toBe(outfits[date]);
  });

  it('excludes the current outfit by its sorted core ids (wardrobeItemId first)', () => {
    expect(input.excludeSignatures).toEqual(['aa-bottoms|zz-top']);
  });

  it('gives no exclusion when the current outfit has no core items', () => {
    const gapOutfits = { ...outfits, '2026-11-18': outfit('gap', [item('loafers', 'footwear')]) };
    expect(buildRegenerateInput({ date: '2026-11-18', outfits: gapOutfits, base }).excludeSignatures).toEqual([]);
    const empty = { ...outfits, '2026-11-18': outfit('empty', []) };
    expect(buildRegenerateInput({ date: '2026-11-18', outfits: empty, base }).excludeSignatures).toEqual([]);
  });

  it('uses the message dates, sorted, and keeps the base fields', () => {
    expect(input.dates).toEqual(DATES);
    expect(input.context).toBe(base.context);
    expect(input.prefs).toBe(base.prefs);
    expect(input.preferenceText).toBe('likes blue');
    expect(input.userGender).toBe('female');
  });
});

describe('buildRegenerateInput with kept pieces', () => {
  it('passes kept ids that are still in the current outfit, by wardrobe id', () => {
    const input = buildRegenerateInput({
      date: '2026-11-18',
      outfits,
      base,
      keptItemIds: ['aa-bottoms', 'loafers', 'gone-after-a-swap'],
    });
    expect(input.mustIncludeItemIds).toEqual(['aa-bottoms', 'loafers']);
  });

  it('omits the field when nothing is kept', () => {
    expect(buildRegenerateInput({ date: '2026-11-18', outfits, base }).mustIncludeItemIds).toBeUndefined();
    expect(buildRegenerateInput({ date: '2026-11-18', outfits, base, keptItemIds: [] }).mustIncludeItemIds).toBeUndefined();
  });
});
