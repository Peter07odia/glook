import { FIXTURE_WARDROBES, getFixtureWardrobe, type FixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import type { WardrobeCategory } from '../../planner/types';

const countByCategory = (w: FixtureWardrobe) => {
  const counts: Partial<Record<WardrobeCategory, number>> = {};
  for (const item of w.items) {
    const c = item.category_type!;
    counts[c] = (counts[c] ?? 0) + 1;
  }
  return counts;
};
const truthValues = (w: FixtureWardrobe) => [...w.truth.values()].map(t => t.attrs);
const names = (w: FixtureWardrobe) => w.items.map(i => i.name.toLowerCase());

test('all six wardrobes exist with the planned sizes', () => {
  expect(FIXTURE_WARDROBES.map(w => [w.id, w.items.length])).toEqual([
    ['female-full', 40],
    ['male-full', 40],
    ['female-sparse', 8],
    ['male-sparse', 8],
    ['mixed-untagged', 20],
    ['large', 150],
  ]);
});

test('female-full category counts', () => {
  expect(countByCategory(getFixtureWardrobe('female-full'))).toEqual({
    tops: 12,
    bottoms: 8,
    dresses: 5,
    outerwear: 5,
    footwear: 7,
    accessories: 3,
  });
  const n = names(getFixtureWardrobe('female-full'));
  expect(n.filter(x => x.includes('skirt'))).toHaveLength(2);
  for (const kind of ['pumps', 'flats', 'sneakers', 'boots']) {
    expect(n.some(x => x.includes(kind))).toBe(true);
  }
});

test('male-full category counts', () => {
  expect(countByCategory(getFixtureWardrobe('male-full'))).toEqual({
    tops: 14,
    bottoms: 9,
    outfit_set: 1,
    outerwear: 5,
    footwear: 7,
    accessories: 4,
  });
  const n = names(getFixtureWardrobe('male-full'));
  for (const kind of ['oxfords', 'loafers', 'sneakers', 'boots', 'tie', 'belt', 'suit']) {
    expect(n.some(x => x.includes(kind))).toBe(true);
  }
});

test('sparse wardrobes have no outerwear', () => {
  expect(countByCategory(getFixtureWardrobe('female-sparse'))).toEqual({ tops: 3, bottoms: 2, dresses: 1, footwear: 2 });
  expect(countByCategory(getFixtureWardrobe('male-sparse'))).toEqual({ tops: 4, bottoms: 2, footwear: 2 });
});

test.each(['female-full', 'male-full'] as const)('%s covers every formality and warmth level', id => {
  const attrs = truthValues(getFixtureWardrobe(id));
  expect(new Set(attrs.map(a => a.formality)).size).toBe(5);
  expect(new Set(attrs.map(a => a.warmth)).size).toBe(5);
  expect(attrs.filter(a => a.activity === 'athletic')).toHaveLength(2);
});

test('female-full has exactly two low-coverage items', () => {
  expect(truthValues(getFixtureWardrobe('female-full')).filter(a => a.coverage === 'low')).toHaveLength(2);
});

test('mixed-untagged: male user with six untagged women’s garments', () => {
  const w = getFixtureWardrobe('mixed-untagged');
  expect(w.userGender).toBe('male');
  const untaggedFemale = w.items.filter(
    i => i.gender_target === 'unknown' && w.truth.get(i.id)!.attrs.effectiveGender === 'female',
  );
  expect(untaggedFemale).toHaveLength(6);
});

test('every item has a truth entry that matches its id, name and category', () => {
  for (const w of FIXTURE_WARDROBES) {
    expect(w.truth.size).toBe(w.items.length);
    for (const item of w.items) {
      const t = w.truth.get(item.id);
      expect(t).toBeDefined();
      expect(t!.name).toBe(item.name);
      expect(t!.category).toBe(item.category_type);
    }
  }
});

test('item ids are unique across all wardrobes, and large has unique names', () => {
  const ids = FIXTURE_WARDROBES.flatMap(w => w.items.map(i => i.id));
  expect(new Set(ids).size).toBe(ids.length);
  const largeNames = getFixtureWardrobe('large').items.map(i => i.name);
  expect(new Set(largeNames).size).toBe(150);
});

test('stored tags agree with the truth record', () => {
  for (const w of FIXTURE_WARDROBES) {
    for (const item of w.items) {
      const cat = item.style_attributes?.categorization;
      expect(cat?.colors?.primary).toEqual(expect.any(String));
      expect(cat?.occasions?.length).toBeGreaterThan(0);
      expect(cat?.seasons?.length).toBeGreaterThan(0);
      const truth = w.truth.get(item.id)!.attrs;
      if (item.gender_target !== 'unknown') expect(truth.effectiveGender).toBe(item.gender_target);
      if (truth.activity === 'athletic') expect(cat.occasions).toContain('workout');
    }
  }
});

test('getFixtureWardrobe throws for an unknown id', () => {
  expect(() => getFixtureWardrobe('nope' as never)).toThrow();
});
