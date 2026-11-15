/**
 * Fixture tests mirroring real bad looks: a suit set under an extra jacket, a
 * sporty graphic tee with a tailored suit, a monogram bag with a printed dress.
 * All items are synthetic; tags are what the v3 photo re-tag would store.
 */
import { auditOutfit } from '../audit/auditOutfit';
import { buildDayRequirement } from '../dayRequirements';
import { generateCandidates } from '../engine/candidates';
import { toEngineItems, type EngineItem, type Outfit } from '../engine/engineItem';
import { finishOutfit } from '../engine/finish';
import { violatedRules } from '../engine/hardRules';
import { planDay, planWeek } from '../engine/planWeek';
import { scoreOutfit, type StylistPrefs } from '../engine/scoring';
import { aestheticRule } from '../engine/styleRules';
import type { DayRequirement, StylistItem } from '../types';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { WardrobeCategory } from '../../planner/types';

const PREFS: StylistPrefs = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() };
const COLD = { tempHighF: 44, tempLowF: 34, chanceOfRain: 10, condition: 'Cloudy' };
const MILD = { tempHighF: 66, tempLowF: 55, chanceOfRain: 10, condition: 'Sunny' };
const DATES = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
const CONTEXT = { events: [], travel: [], special: [], noWork: true };

type Tags = Record<string, unknown>;

const saved = (id: string, name: string, category: WardrobeCategory, color: string, tags: Tags): SavedWardrobeItem =>
  ({
    id,
    membership_id: `m-${id}`,
    is_favorite: false,
    name,
    image_url: `https://example.test/${id}.jpg`,
    source_type: 'user_upload',
    category_type: category,
    category_override: category,
    gender_target: 'female',
    style_attributes: {
      categorization: {
        colors: { primary: color },
        stylist: { coverage: 'medium', activity: 'everyday', confidence: 0.9, stylistVersion: 3, ...tags },
      },
    },
  }) as unknown as SavedWardrobeItem;

const SUIT_TAGS = { formality: 3, formalityMax: 4, warmth: 3, aesthetic: 'classic', texture: 'wool_tailored', setContents: ['outerwear', 'bottom'] };

const SUIT_WARDROBE: SavedWardrobeItem[] = [
  saved('suit', 'Taupe Tailored Suit Set', 'outfit_set', 'taupe', SUIT_TAGS),
  saved('moto', 'Black Leather Moto Jacket', 'outerwear', 'black', { formality: 2, formalityMax: 3, warmth: 4, aesthetic: 'edgy', texture: 'leather' }),
  saved('coat', 'Camel Wool Coat', 'outerwear', 'camel', { formality: 3, formalityMax: 4, warmth: 5, aesthetic: 'classic' }),
  saved('tee', 'Green 66 Graphic Tee', 'tops', 'green', { formality: 2, formalityMax: 3, warmth: 2, aesthetic: 'sporty', patternScale: 'bold', warmthMax: 3 }),
  saved('blouse', 'Ivory Silk Blouse', 'tops', 'ivory', { formality: 3, formalityMax: 4, warmth: 3, aesthetic: 'classic', texture: 'silk_satin' }),
  saved('knit', 'Grey Fine Knit Sweater', 'tops', 'grey', { formality: 2, formalityMax: 3, warmth: 3, aesthetic: 'minimal', texture: 'knit' }),
  saved('jeans', 'Blue Straight Jeans', 'bottoms', 'blue', { formality: 2, formalityMax: 3, warmth: 3, aesthetic: 'minimal', texture: 'denim' }),
  saved('trousers', 'Black Wide Leg Trousers', 'bottoms', 'black', { formality: 3, formalityMax: 4, warmth: 3, aesthetic: 'classic' }),
  saved('combat', 'Black Combat Boots', 'footwear', 'black', { formality: 2, formalityMax: 3, warmth: 4, aesthetic: 'edgy', visualWeight: 'heavy' }),
  saved('loafers', 'Brown Leather Loafers', 'footwear', 'brown', { formality: 3, formalityMax: 4, warmth: 3, aesthetic: 'classic', visualWeight: 'medium' }),
];

const itemsOf = (wardrobe: SavedWardrobeItem[]) => toEngineItems(wardrobe, 'female');
const byId = (items: EngineItem[]) => new Map(items.map(i => [i.id, i]));
const catalogOf = (items: EngineItem[]): Map<string, StylistItem> => new Map(items.map(i => [i.id, i]));

describe('outfit sets with setContents', () => {
  const items = itemsOf(SUIT_WARDROBE);
  const get = (id: string) => byId(items).get(id)!;
  const coldReq = buildDayRequirement(CONTEXT, DATES[0], COLD);

  test('a suit set (outerwear + bottom) is never planned under an extra jacket, all week', async () => {
    const draft = await planWeek({
      wardrobeItems: SUIT_WARDROBE,
      userGender: 'female',
      context: CONTEXT,
      dates: DATES,
      forecastByDate: Object.fromEntries(DATES.map(d => [d, COLD])),
      prefs: PREFS,
    });
    const withSuit = draft.days.filter(d => d.outfit.items.some(i => i.id === 'suit'));
    expect(withSuit.length).toBeGreaterThan(0);
    for (const day of draft.days) {
      const ids = day.outfit.items.map(i => i.id);
      if (ids.includes('suit')) expect(day.outfit.items.filter(i => i.category === 'outerwear')).toEqual([]);
      const req = buildDayRequirement(CONTEXT, day.date, COLD);
      expect(auditOutfit({ itemIds: ids, requirement: req, catalog: catalogOf(items), userGender: 'female' })).toEqual([]);
    }
  });

  test('"Plan this day" with the suit kept adds no jacket on a cold day', async () => {
    const day = await planDay({
      wardrobeItems: SUIT_WARDROBE,
      userGender: 'female',
      context: CONTEXT,
      dates: [DATES[0]],
      forecastByDate: { [DATES[0]]: COLD },
      prefs: PREFS,
      date: DATES[0],
      excludeSignatures: [],
      mustIncludeItemIds: ['suit'],
    });
    expect(day.outfit.items.map(i => i.id)).toContain('suit');
    expect(day.outfit.items.filter(i => i.category === 'outerwear')).toEqual([]);
  });

  test('the engine and the auditor both reject a set with its own jacket under another jacket', () => {
    const outfit: Outfit = { core: [get('suit'), get('blouse')], footwear: get('loafers'), outerwear: get('moto'), accessories: [] };
    expect(violatedRules(outfit, coldReq, { eligibleOuterwearExists: true })).toContain('composition');
    const audit = auditOutfit({
      itemIds: ['suit', 'blouse', 'loafers', 'moto'],
      requirement: coldReq,
      catalog: catalogOf(items),
      userGender: 'female',
    });
    expect(audit.map(v => v.code)).toContain('composition');
  });

  test('a set that includes outerwear satisfies a cold day on its own', () => {
    const outfit: Outfit = { core: [get('suit'), get('blouse')], footwear: get('loafers'), accessories: [] };
    expect(violatedRules(outfit, coldReq, { eligibleOuterwearExists: true })).toEqual([]);
    const audit = auditOutfit({ itemIds: ['suit', 'blouse', 'loafers'], requirement: coldReq, catalog: catalogOf(items), userGender: 'female' });
    expect(audit).toEqual([]);
    const pick = generateCandidates(items, coldReq, PREFS).candidates.find(c => c.core.some(i => i.id === 'suit'))!;
    expect(finishOutfit(pick, items, coldReq, PREFS).outerwear).toBeUndefined();
  });

  test('a set that includes a top gets no added top, and an added top is a composition fault', () => {
    const coord = itemsOf([saved('coord', 'Pink Knit Co-ord Set', 'outfit_set', 'pink', { formality: 2, formalityMax: 3, warmth: 3, setContents: ['top', 'bottom'] })])[0];
    const pool = [...items, coord];
    const mild = buildDayRequirement(CONTEXT, DATES[0], MILD);
    const withCoord = generateCandidates(pool, mild, PREFS, { keep: 400 }).candidates.filter(c => c.core.some(i => i.id === 'coord'));
    expect(withCoord.length).toBeGreaterThan(0);
    for (const c of withCoord) expect(c.core.map(i => i.id)).toEqual(['coord']);
    const bad: Outfit = { core: [coord, get('knit')], footwear: get('loafers'), accessories: [] };
    expect(violatedRules(bad, mild, { eligibleOuterwearExists: false })).toContain('composition');
    expect(
      auditOutfit({ itemIds: ['coord', 'knit', 'loafers'], requirement: mild, catalog: catalogOf(pool), userGender: 'female' }).map(v => v.code),
    ).toContain('composition');
  });

  test('a set without setContents behaves as before (one top allowed, jacket allowed)', () => {
    const plainSuit = itemsOf([saved('suit2', 'Navy Suit Set', 'outfit_set', 'navy', { ...SUIT_TAGS, setContents: undefined })])[0];
    const outfit: Outfit = { core: [plainSuit, get('blouse')], footwear: get('loafers'), outerwear: get('coat'), accessories: [] };
    expect(violatedRules(outfit, coldReq, { eligibleOuterwearExists: true })).toEqual([]);
  });
});

describe('aesthetic coherence', () => {
  const items = itemsOf(SUIT_WARDROBE);
  const get = (id: string) => byId(items).get(id)!;
  const req: DayRequirement = { ...buildDayRequirement(CONTEXT, DATES[0], MILD), formality: [2, 4] };

  test('sporty with classic tailoring is a strong penalty; matching moods earn a small bonus', () => {
    const clash = aestheticRule({ core: [get('suit'), get('tee')], footwear: get('loafers'), accessories: [] }, req);
    const coherent = aestheticRule({ core: [get('suit'), get('blouse')], footwear: get('loafers'), accessories: [] }, req);
    expect(clash.points).toBeLessThanOrEqual(-20);
    expect(coherent.points).toBeGreaterThan(0);
    expect(coherent.points).toBeLessThan(10);
  });

  test('street with glam clashes; untagged pieces score nothing', () => {
    const [streetTop, glamShoe, plain] = itemsOf([
      saved('st', 'Oversized Hoodie', 'tops', 'grey', { formality: 2, warmth: 3, aesthetic: 'street' }),
      saved('gl', 'Silver Stiletto Heels', 'footwear', 'silver', { formality: 2, formalityMax: 5, warmth: 2, aesthetic: 'glam' }),
      saved('pl', 'Black Jeans', 'bottoms', 'black', { formality: 2, warmth: 3 }),
    ]);
    expect(aestheticRule({ core: [streetTop, plain], footwear: glamShoe, accessories: [] }, req).points).toBeLessThanOrEqual(-20);
    expect(aestheticRule({ core: [plain], footwear: null, accessories: [] }, req).points).toBe(0);
  });

  test('a sporty crop top with heeled knee boots clashes', () => {
    const [crop, boots] = itemsOf([
      saved('crop', 'White 66 Sporty Crop Top', 'tops', 'white', { formality: 2, warmth: 2, aesthetic: 'sporty', length: 'cropped' }),
      saved('kb', 'Black Heeled Knee Boots', 'footwear', 'black', { formality: 2, formalityMax: 4, warmth: 4, aesthetic: 'glam' }),
    ]);
    expect(aestheticRule({ core: [crop, get('jeans')], footwear: boots, accessories: [] }, req).points).toBeLessThanOrEqual(-20);
  });

  test('a graphic sporty tee with a tailored suit loses to a coherent option', () => {
    const { candidates } = generateCandidates(items, req, PREFS, { keep: 400 });
    const suitWith = (top: string) => candidates.find(c => c.core.some(i => i.id === 'suit') && c.core.some(i => i.id === top));
    const coherent = suitWith('blouse');
    expect(coherent).toBeDefined();
    const clash = suitWith('tee');
    if (clash) expect(clash.score).toBeLessThan(coherent!.score);
    const best = candidates[0];
    expect(best.core.some(i => i.id === 'suit') && best.core.some(i => i.id === 'tee')).toBe(false);
  });
});

describe('logo prints', () => {
  const [dress, monogram, plainBag, flats] = itemsOf([
    saved('dress', 'Marble Print Midi Dress', 'dresses', 'white', {
      formality: 3, warmth: 2, patternScale: 'bold', colorFamily: 'blue', isNeutral: false, aesthetic: 'romantic',
    }),
    saved('lv', 'Brown Canvas Shoulder Bag', 'accessories', 'brown', { formality: 3, warmth: 3, hasLogoPrint: true }),
    saved('tan', 'Tan Leather Shoulder Bag', 'accessories', 'tan', { formality: 3, warmth: 3 }),
    saved('flats', 'Nude Ballet Flats', 'footwear', 'nude', { formality: 3, warmth: 2, visualWeight: 'light' }),
  ]);
  const req: DayRequirement = { ...buildDayRequirement(CONTEXT, DATES[0], MILD), formality: [3, 3] };

  test('the monogram bag reads as a bold print and the dress as its photo colour', () => {
    expect(monogram.attrs.patternScale).toBe('bold');
    expect(dress.attrs.colorFamily).toBe('blue');
  });

  test('a monogram bag with a printed dress is penalised against a plain bag', () => {
    const withLogo = scoreOutfit({ core: [dress], footwear: flats, accessories: [monogram] }, req, PREFS).score;
    const withPlain = scoreOutfit({ core: [dress], footwear: flats, accessories: [plainBag] }, req, PREFS).score;
    expect(withLogo).toBeLessThan(withPlain);
    const { candidates } = generateCandidates([dress, monogram, plainBag, flats], req, PREFS);
    expect(candidates[0].bag?.id).toBe('tan');
  });
});
