/** Outerwear only when the day needs it; otherwise an optional layer rides along. Synthetic items only. */
import { planDay, planWeek, type PlanWeekInput } from '../engine/planWeek';
import { judgePromptText } from '../engine/photoJudge';
import { generateCandidates } from '../engine/candidates';
import { toEngineItems } from '../engine/engineItem';
import { buildDayRequirement } from '../dayRequirements';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const PREFS = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
const MILD = { tempHighF: 68, tempLowF: 55, chanceOfRain: 10, condition: 'Sunny' };
const RAINY = { ...MILD, chanceOfRain: 80, condition: 'Rain' };
const COLD = { tempHighF: 44, tempLowF: 34, chanceOfRain: 10, condition: 'Cloudy' };
const CONTEXT = { events: [], travel: [], special: [], noWork: true };
const DATES = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];

const saved = (id: string, name: string, category: string, tags: Record<string, unknown>): SavedWardrobeItem =>
  ({
    id,
    membership_id: `m-${id}`,
    is_favorite: false,
    name,
    image_url: `https://example.test/${id}.jpg`,
    source_type: 'user_upload',
    category_type: category,
    gender_target: 'female',
    style_attributes: {
      categorization: {
        colors: { primary: 'black' },
        stylist: { formality: 2, formalityMax: 3, warmth: 3, coverage: 'medium', activity: 'everyday', stylistVersion: 4, ...tags },
      },
    },
  }) as unknown as SavedWardrobeItem;

const WARDROBE = [
  saved('dress', 'Grey Knit Maxi Dress', 'dresses', { length: 'long', texture: 'knit' }),
  saved('tee', 'White Tee', 'tops', {}),
  saved('knit', 'Navy Knit Top', 'tops', {}),
  saved('jeans', 'Blue Jeans', 'bottoms', {}),
  saved('trousers', 'Black Trousers', 'bottoms', {}),
  saved('boots', 'Black Ankle Boots', 'footwear', { warmth: 4 }),
  saved('sneakers', 'White Sneakers', 'footwear', {}),
  saved('moto', 'Black Leather Moto Jacket', 'outerwear', { warmth: 3, texture: 'leather', role: 'statement' }),
  saved('denim', 'Blue Denim Jacket', 'outerwear', { warmth: 3, texture: 'denim' }),
  saved('coat', 'Black Wool Coat', 'outerwear', { warmth: 5 }),
];

const week = (weather: typeof MILD, over: Partial<PlanWeekInput> = {}) =>
  planWeek({
    wardrobeItems: WARDROBE,
    userGender: 'female',
    context: CONTEXT,
    dates: DATES,
    forecastByDate: Object.fromEntries(DATES.map(d => [d, weather])),
    prefs: PREFS,
    ...over,
  });

test('a mild day has no outerwear in the outfit and an optional layer instead', async () => {
  const draft = await week(MILD);
  for (const day of draft.days) {
    expect(day.outfit.items.filter(i => i.category === 'outerwear')).toEqual([]);
  }
  const withLayer = draft.days.filter(d => d.outfit.optionalLayer);
  expect(withLayer.length).toBeGreaterThan(0);
  for (const day of withLayer) {
    expect(day.outfit.optionalLayer).toMatchObject({ category: 'outerwear', source: 'wardrobe', ownershipSource: 'owned' });
  }
  // The optional layer rotates like a worn one: no layer offered more than twice a week.
  const uses = new Map<string, number>();
  for (const d of withLayer) uses.set(d.outfit.optionalLayer!.id, (uses.get(d.outfit.optionalLayer!.id) ?? 0) + 1);
  for (const n of uses.values()) expect(n).toBeLessThanOrEqual(2);
});

test('"Plan this day" on a mild day offers the layer instead of wearing it', async () => {
  const day = await planDay({
    wardrobeItems: WARDROBE,
    userGender: 'female',
    context: CONTEXT,
    dates: [DATES[0]],
    forecastByDate: { [DATES[0]]: MILD },
    prefs: PREFS,
    date: DATES[0],
    excludeSignatures: [],
  });
  expect(day.outfit.items.some(i => i.category === 'outerwear')).toBe(false);
  expect(day.outfit.optionalLayer).toBeDefined();
});

test.each([
  ['cold', COLD],
  ['rainy', RAINY],
])('a %s day keeps the required outerwear and offers no optional layer', async (_label, weather) => {
  const draft = await week(weather);
  const planned = draft.days.filter(d => d.outfit.items.length > 0);
  expect(planned.length).toBeGreaterThan(0);
  for (const day of planned) {
    expect(day.outfit.items.some(i => i.category === 'outerwear')).toBe(true);
    expect(day.outfit.optionalLayer).toBeUndefined();
  }
});

test('the judge is told the layer is optional', () => {
  const items = toEngineItems(WARDROBE, 'female');
  const req = buildDayRequirement(CONTEXT, DATES[0], MILD);
  const options = generateCandidates(items, req, PREFS).candidates.slice(0, 2);
  const prompt = judgePromptText(options, req, { userGender: 'female' }, new Map());
  expect(prompt).toContain('A coat or jacket is optional');
  expect(prompt).toContain('never choose an option only because it has a coat');
});
