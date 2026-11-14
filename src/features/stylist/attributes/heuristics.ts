/**
 * Deterministic stylist attributes from what is already stored for an item
 * (name, category, AI tags). Always returns a full record, so the engine never
 * runs on missing data; model values and user overrides take precedence later.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { inferGenderSignalFromText, normalizeItemTarget } from '../../../lib/personalization';
import { wardrobeItemCategory } from '../../chat/categoryInference';
import type { WardrobeCategory } from '../../planner/types';
import type {
  Activity,
  EffectiveGender,
  GarmentLength,
  Level,
  Metal,
  Silhouette,
  StyleRole,
  StylistAttributes,
  Texture,
  VisualWeight,
} from '../types';
import { colorFamilyOf, colorValueOf, isNeutralColor } from './color';
import { impliedGenderFromGarment } from './garmentGender';

export { impliedGenderFromGarment };

const clamp = (n: number): Level => Math.min(5, Math.max(1, Math.round(n))) as Level;

const lowerList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map(v => v.toLowerCase()) : [];

interface ItemSignals {
  text: string;
  /** Name and detected sub-category only: shape words from a description often describe the rest of the styled photo. */
  garmentText: string;
  /** Primary, secondary and accent colour names. */
  colorWords: string[];
  category: WardrobeCategory | undefined;
  occasions: string[];
  seasons: string[];
  materials: string[];
  patterns: string[];
  primaryColor: string | null;
}

function signalsOf(item: SavedWardrobeItem): ItemSignals {
  const cat = item.style_attributes?.categorization ?? {};
  const text = [item.name, cat.detectedSubCategory, cat.description, item.ai_analysis?.description]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' ')
    .toLowerCase();
  const primary = typeof cat.colors?.primary === 'string' ? cat.colors.primary : null;
  const garmentText = [item.name, cat.detectedSubCategory]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' ')
    .toLowerCase();
  const colorWords = [primary, cat.colors?.secondary, ...lowerList(cat.colors?.accents)]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .map(v => v.toLowerCase());
  return {
    text,
    garmentText,
    colorWords,
    category: wardrobeItemCategory(item) ?? item.category_type ?? undefined,
    occasions: lowerList(cat.occasions),
    seasons: lowerList(cat.seasons),
    materials: lowerList(cat.materials),
    patterns: lowerList(cat.patterns),
    primaryColor: primary,
  };
}

// ── activity ────────────────────────────────────────────────────────────────

const SWIM = /bikini|swimsuit|swimwear|swim trunks|\bswim\b|board shorts/;
const SLEEP = /sleepwear|nightgown|nightdress|\bsleep\b/;
const LOUNGE = /pajama|pyjama|loungewear|\blounge\b|\brobe\b/;
const ATHLETIC = /\bgym\b|workout|running|sports bra|track pants?|athletic|training|yoga/;

function activityOf(s: ItemSignals): Activity {
  if (SWIM.test(s.text)) return 'swim';
  if (SLEEP.test(s.text)) return 'sleep';
  if (LOUNGE.test(s.text)) return 'lounge';
  if (ATHLETIC.test(s.text)) return 'athletic';
  if (s.occasions.length > 0 && s.occasions.every(o => o === 'workout')) return 'athletic';
  return 'everyday';
}

// ── formality ───────────────────────────────────────────────────────────────

const OCCASION_RANK: Array<[RegExp, Level]> = [
  [/formal|evening|wedding|cocktail|black tie|gala/, 5],
  [/business|party/, 4],
  [/work|office|date|brunch|smart/, 3],
  [/casual|weekend|beach|travel|everyday|lounge|street/, 2],
  [/workout|gym|sport/, 1],
];

const FLOOR_4 = /\bsuit\b|tuxedo|\bgown\b|court heel|sequin|bandage|embellished|rhinestone|satin.*evening|evening.*satin/;
/** Crystal as a material or trim, not the colour words "crystal blue" or "crystal clear". */
const CRYSTAL = /\bcrystals?\b(?! (?:blue|clear)\b)/;
const FLOOR_3 = /blazer|loafer|trouser|blouse/;
const CEILING_2 = /hoodie|sneaker|\btee\b|t-shirt|jogger|denim short|sweatshirt/;
/** Occasions that do not mark an evening piece as casual-friendly. */
const SOCIAL_OCCASION = /date|party/;

const floor4Word = (text: string): boolean => FLOOR_4.test(text) || CRYSTAL.test(text);

/** [low, high] from occasion tags alone, before garment floors and ceilings. */
function occasionRange(occasions: string[]): [number, number] | null {
  const tagged = occasions
    .map(o => ({ o, r: OCCASION_RANK.find(([pattern]) => pattern.test(o))?.[1] }))
    .filter((t): t is { o: string; r: Level } => !!t.r);
  if (tagged.length === 0) return null;
  const hi = Math.max(...tagged.map(t => t.r));
  // An evening piece (two or more formal tags) is not made casual by 'date' or 'party'.
  const evening = tagged.filter(t => t.r === 5).length >= 2;
  const lowSource = evening ? tagged.filter(t => !SOCIAL_OCCASION.test(t.o)) : tagged;
  let lo = Math.min(...lowSource.map(t => t.r));
  if (evening) lo = Math.max(lo, 4);
  // Tagged only work and business: a business piece, not smart casual.
  if (lo === 3 && hi === 4) lo = 4;
  return [lo, hi];
}

/**
 * Formality range [low, high]. Vision tags list every occasion an item suits,
 * so the lowest occasion is the item's everyday level and the highest is how
 * far it dresses up. Garment floors and ceilings apply to both ends.
 */
function formalityRangeOf(s: ItemSignals, activity: Activity): [Level, Level] {
  if (activity !== 'everyday') return [1, 1];
  const fromOccasions = occasionRange(s.occasions);
  let lo: number = fromOccasions?.[0] ?? 2;
  let hi: number = fromOccasions?.[1] ?? 2;
  const floor = (n: number) => {
    lo = Math.max(lo, n);
    hi = Math.max(hi, n);
  };
  if (floor4Word(s.text) || (s.category === 'footwear' && /oxford/.test(s.text))) floor(4);
  if (FLOOR_3.test(s.text)) floor(3);
  if (CEILING_2.test(s.text)) {
    lo = Math.min(lo, 2);
    hi = Math.min(hi, 2);
  }
  return [clamp(lo), clamp(Math.max(lo, hi))];
}

// ── warmth ──────────────────────────────────────────────────────────────────

const TEE_LIKE = /\btee\b|t-shirt|\btank\b|\bpolo\b|camisole|\bcami\b/;
const MATERIAL_WARMTH: Array<[RegExp, Level]> = [
  [/\bdown\b|puffer|shearling|heavy wool/, 5],
  [/wool|merino|cashmere|fleece|\bknit|corduroy|leather|flannel|sherpa/, 4],
  [/denim|twill|poplin|suede|velvet|gabardine|tweed/, 3],
  [/silk|jersey|satin/, 2],
  [/linen|mesh|chiffon|seersucker/, 1],
];
const COOLER = /sleeveless|\btank\b|shorts|sandal|crop/;
const WARMER = /long[- ]sleeve|turtleneck/;

function footwearWarmth(text: string): Level {
  if (/sandal|slide|flip[- ]flop|espadrille/.test(text)) return 1;
  if (/boot/.test(text)) return /knee[- ]high|shearling|snow|winter/.test(text) ? 5 : 4;
  return 2;
}

function materialWarmth(s: ItemSignals): number | null {
  const haystack = `${s.materials.join(' ')} ${s.text}`;
  for (const [pattern, level] of MATERIAL_WARMTH) {
    if (pattern.test(haystack)) return level;
  }
  if (/cotton/.test(haystack)) return TEE_LIKE.test(s.text) ? 2 : 3;
  return null;
}

function warmthOf(s: ItemSignals): Level {
  if (s.category === 'footwear') return footwearWarmth(s.text);
  let level = materialWarmth(s) ?? 3;
  if (COOLER.test(s.text)) level -= 1;
  if (WARMER.test(s.text)) level += 1;
  level = clamp(level);
  const onlySummer = s.seasons.length > 0 && s.seasons.every(x => x === 'summer');
  const onlyWinter = s.seasons.length > 0 && s.seasons.every(x => x === 'winter');
  if (onlySummer) level = Math.min(level, 2);
  if (onlyWinter) level = Math.max(level, 4);
  return clamp(level);
}

// ── pattern, statement, coverage ────────────────────────────────────────────

const BOLD_PATTERN = /floral|animal|leopard|zebra|snake|graphic|tartan|large plaid|large stripe|tie[- ]dye|camo|abstract|paisley/;
const STATEMENT_WORDS = /sequin|metallic|neon|embellished|glitter|beaded/;
const LOW_COVERAGE = /crop|\bmini\b|bodycon|backless|bralette|plung|short shorts|sheer|sports bra|camisole|\bcami\b/;
const HIGH_COVERAGE = /maxi|long[- ]sleeve|turtleneck|wide[- ]leg trouser|\bcoat\b|\bgown\b/;

function patternScaleOf(s: ItemSignals): StylistAttributes['patternScale'] {
  const named = s.patterns.filter(p => p && p !== 'solid');
  if (named.length === 0) return 'solid';
  return named.some(p => BOLD_PATTERN.test(p)) ? 'bold' : 'small';
}

function coverageOf(s: ItemSignals): StylistAttributes['coverage'] {
  if (LOW_COVERAGE.test(s.text)) return 'low';
  if (HIGH_COVERAGE.test(s.text)) return 'high';
  return 'medium';
}

// ── style facts: silhouette, length, texture, weight, metal, role ──────────

const OVERSIZED = /\boversized?\b|boyfriend/;
const FITTED = /\bfitted\b|bodycon|skinny|\bslim\b|corset/;
const RELAXED = /wide[- ]leg|relaxed|\bloose\b|flowy|slouchy/;

function silhouetteOf(s: ItemSignals): Silhouette {
  if (OVERSIZED.test(s.garmentText)) return 'oversized';
  if (FITTED.test(s.garmentText)) return 'fitted';
  if (RELAXED.test(s.garmentText)) return 'relaxed';
  return 'regular';
}

const CROPPED = /\bcrop/;
/** "Long sleeve" is not a long garment. */
const LONG = /\bmaxi\b|\bmidi\b|\blong\b(?![- ]sleeve)|longline|trench|\b(?:over|rain)?coats?\b/;

function lengthOf(s: ItemSignals): GarmentLength {
  if (CROPPED.test(s.garmentText)) return 'cropped';
  if (LONG.test(s.garmentText)) return 'long';
  return 'regular';
}

/** First match wins: surface finishes, then hides, then cloth. */
const TEXTURE_WORDS: Array<[RegExp, Texture]> = [
  [/sequin|embellish|beaded|rhinestone|glitter|\bcrystals?\b/, 'sequin_embellished'],
  [/\bfur\b|shearling|sherpa|teddy/, 'fur_shearling'],
  [/\blace\b|sheer|\bmesh\b|tulle|chiffon|organza/, 'sheer_lace'],
  [/leather|patent|\bpu\b/, 'leather'],
  [/suede/, 'suede'],
  [/denim|\bjeans?\b|chambray/, 'denim'],
  [/\bknit|sweater|jumper|cardigan|cashmere|merino|crochet|cable/, 'knit'],
  [/\bsilk|satin|charmeuse/, 'silk_satin'],
  [/wool|tweed|gabardine|suiting/, 'wool_tailored'],
  [/nylon|technical|performance|gore[- ]?tex|softshell|waterproof|windbreaker|puffer/, 'technical'],
  [/cotton|linen|poplin|jersey|twill|seersucker|canvas|\btee\b|t-shirt/, 'cotton'],
  // Last, so a named cloth such as cotton wins over the cut word.
  [/tailored/, 'wool_tailored'],
];

function textureOf(s: ItemSignals): Texture {
  const haystack = `${s.materials.join(' ')} ${s.garmentText}`;
  return TEXTURE_WORDS.find(([pattern]) => pattern.test(haystack))?.[1] ?? 'other';
}

const HEAVY = /boot|combat|platform|chunky/;
const LIGHT = /sandal|\bflats?\b|slingback|\bpumps?\b|kitten/;

function visualWeightOf(s: ItemSignals): VisualWeight {
  if (HEAVY.test(s.garmentText)) return 'heavy';
  if (LIGHT.test(s.garmentText)) return 'light';
  return 'medium';
}

function metalOf(s: ItemSignals): Metal {
  const haystack = [s.garmentText, ...s.colorWords, ...s.materials].join(' ');
  const gold = /\bgold\b|\bbrass\b/.test(haystack);
  const silver = /\bsilver\b|\bchrome\b|\bgunmetal\b|\bpewter\b/.test(haystack);
  if (gold && silver) return 'mixed';
  if (gold) return 'gold';
  if (silver) return 'silver';
  return 'none';
}

const LAYER_WORDS = /blazer|cardigan/;

/** Layer pieces first; otherwise a statement piece; otherwise a base. */
function styleRoleOf(category: WardrobeCategory | undefined, garmentText: string, statement: boolean): StyleRole {
  if (category === 'outerwear' || LAYER_WORDS.test(garmentText)) return 'layer';
  return statement ? 'statement' : 'base';
}

// ── gender ──────────────────────────────────────────────────────────────────

function effectiveGenderOf(item: SavedWardrobeItem, s: ItemSignals): EffectiveGender {
  const stored = normalizeItemTarget(item.gender_target);
  if (stored !== 'unknown') return stored;
  const fromWords = inferGenderSignalFromText(item.name, item.ai_analysis?.description);
  if (fromWords !== 'unknown') return fromWords;
  return impliedGenderFromGarment(s.text) ?? 'unknown';
}

// ── entry point ─────────────────────────────────────────────────────────────

export function deriveStylistAttributes(item: SavedWardrobeItem): StylistAttributes {
  const s = signalsOf(item);
  const activity = activityOf(s);
  const colorSource = s.primaryColor ?? item.name;
  const patternScale = patternScaleOf(s);
  const namedFamily = colorFamilyOf(colorSource) ?? colorFamilyOf(item.name);
  // Grey is only a default when nothing names a colour; colorKnown records that.
  const colorFamily = namedFamily ?? 'grey';
  const isNeutral = colorFamilyOf(colorSource) ? isNeutralColor(colorSource) : true;
  const colorValue = colorValueOf(colorSource);

  const [formality, formalityMax] = formalityRangeOf(s, activity);
  const statement = patternScale === 'bold' || (!isNeutral && colorValue !== 'dark') || STATEMENT_WORDS.test(s.text);

  return {
    formality,
    formalityMax,
    warmth: warmthOf(s),
    colorFamily,
    colorKnown: namedFamily !== null,
    colorValue,
    isNeutral,
    patternScale,
    statement,
    coverage: coverageOf(s),
    activity,
    effectiveGender: effectiveGenderOf(item, s),
    silhouette: silhouetteOf(s),
    length: lengthOf(s),
    texture: textureOf(s),
    visualWeight: visualWeightOf(s),
    metal: metalOf(s),
    role: styleRoleOf(s.category, s.garmentText, statement),
    source: 'heuristic',
  };
}
