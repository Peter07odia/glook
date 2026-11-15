/** Stylist v4: the photo's category and set contents drive composition. Synthetic items only. */
import { normalizeModelStylist, STYLIST_VERSION, toStylistItem } from '../attributes/resolve';
import { buildDayRequirement } from '../dayRequirements';
import { generateCandidates } from '../engine/candidates';
import { toEngineItems } from '../engine/engineItem';
import { planWeek } from '../engine/planWeek';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const PREFS = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
const MILD = { tempHighF: 66, tempLowF: 55, chanceOfRain: 10, condition: 'Sunny' };
const CONTEXT = { events: [], travel: [], special: [], noWork: true };
const DATES = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];

const saved = (id: string, name: string, category: string, stylist: Record<string, unknown>): SavedWardrobeItem =>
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
        stylist: { formality: 2, formalityMax: 3, warmth: 3, coverage: 'medium', activity: 'everyday', stylistVersion: 4, ...stylist },
      },
    },
  }) as unknown as SavedWardrobeItem;

const SHIRT_SET = saved('set', 'Plaid Button Up Shirt', 'bottoms', { photoCategory: 'outfit_set', setContents: ['top', 'bottom'] });
const WARDROBE = [
  SHIRT_SET,
  saved('tee', 'White Tee', 'tops', {}),
  saved('knit', 'Grey Knit Top', 'tops', {}),
  saved('jeans', 'Blue Jeans', 'bottoms', {}),
  saved('loafers', 'Black Loafers', 'footwear', {}),
  saved('sneakers', 'White Sneakers', 'footwear', {}),
];

test('STYLIST_VERSION is 4', () => {
  expect(STYLIST_VERSION).toBe(4);
});

test('normalize keeps a valid photoCategory and drops garbage', () => {
  expect(normalizeModelStylist({ photoCategory: 'outfit_set' })).toEqual({ photoCategory: 'outfit_set' });
  expect(normalizeModelStylist({ photoCategory: 'hat' })).toEqual({});
});

test('an item stored as bottoms whose photo is a top+bottom set resolves as a set and keeps its contents', () => {
  const item = toStylistItem(SHIRT_SET)!;
  expect(item.category).toBe('outfit_set');
  expect(item.attrs.setContents).toEqual(['top', 'bottom']);
});

test('that set never gets an added top, nor is it paired as a skirt', async () => {
  const items = toEngineItems(WARDROBE, 'female');
  const req = buildDayRequirement(CONTEXT, DATES[0], MILD);
  const withSet = generateCandidates(items, req, PREFS, { keep: 400 }).candidates.filter(c => c.core.some(i => i.id === 'set'));
  expect(withSet.length).toBeGreaterThan(0);
  for (const c of withSet) expect(c.core.map(i => i.id)).toEqual(['set']);
  const draft = await planWeek({
    wardrobeItems: WARDROBE,
    userGender: 'female',
    context: CONTEXT,
    dates: DATES,
    forecastByDate: Object.fromEntries(DATES.map(d => [d, MILD])),
    prefs: PREFS,
  });
  for (const day of draft.days) {
    const ids = day.outfit.items.map(i => i.id);
    if (ids.includes('set')) expect(day.outfit.items.filter(i => i.category === 'tops' || i.category === 'bottoms')).toEqual([]);
  }
});
