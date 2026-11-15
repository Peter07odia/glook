/**
 * Whole-outfit style rules (research: base + interest + third piece + bridge).
 * Each rule scores a complete outfit (core, footwear, outerwear, bag) and
 * returns points plus, when it added points, one short user-readable note.
 * Rules that need a style fact (silhouette, texture, weight, metal) score 0
 * when the fact is missing, so untagged items behave as before.
 * Pure; no runtime services.
 */
import type { Aesthetic, DayRequirement, Texture } from '../types';
import { colorFamilyOf } from '../attributes/color';
import type { EngineItem, Outfit } from './engineItem';

export interface RuleResult {
  points: number;
  note?: string;
}

export type StyleRule = (outfit: Outfit, req: DayRequirement) => RuleResult;

export const BRIDGE_POINTS = 15;
export const NO_BRIDGE_POINTS = -10;

const NONE: RuleResult = { points: 0 };

// ── shared helpers ──────────────────────────────────────────────────────────

interface Parts {
  clothes: EngineItem[];
  pieces: EngineItem[];
  bridges: EngineItem[];
}

/** Piece lists per outfit, built once: the rules run thousands of times per plan. */
const PARTS = new WeakMap<Outfit, Parts>();

function partsOf(o: Outfit): Parts {
  const cached = PARTS.get(o);
  if (cached) return cached;
  const clothes = o.core.slice();
  if (o.outerwear) clothes.push(o.outerwear);
  const pieces = o.core.slice();
  if (o.footwear) pieces.push(o.footwear);
  if (o.outerwear) pieces.push(o.outerwear);
  for (const a of o.accessories) pieces.push(a);
  const bridges = o.accessories.filter(a => a.isBag);
  if (o.footwear) bridges.push(o.footwear);
  const parts = { clothes, pieces, bridges };
  PARTS.set(o, parts);
  return parts;
}

/** Garments: core plus the outer layer. */
const clothesOf = (o: Outfit): EngineItem[] => partsOf(o).clothes;
/** Every piece of the look. */
const piecesOf = (o: Outfit): EngineItem[] => partsOf(o).pieces;
/** Bag first, then shoes: the pieces that can bridge a look. */
const bridgePiecesOf = (o: Outfit): EngineItem[] => partsOf(o).bridges;

/** Garment nouns, multi-word phrases first, matched as whole words in the item name. */
const NOUNS = [
  'knee boots', 'ankle boots', 'combat boots', 'boots', 'pumps', 'sneakers', 'sandals', 'loafers', 'heels', 'flats',
  'mules', 'trainers', 'runners', 'shoes',
  'shoulder bag', 'crossbody', 'tote', 'clutch', 'backpack', 'bag',
  'trench coat', 'trench', 'blazer', 'leather jacket', 'denim jacket', 'jacket', 'coat', 'cardigan', 'vest', 'parka', 'bomber',
  'midi dress', 'mini dress', 'maxi dress', 'slip dress', 'shirt dress', 'sundress', 'dress', 'gown', 'jumpsuit',
  'jeans', 'trousers', 'shorts', 'pants', 'leggings', 'mini skirt', 'midi skirt', 'skirt',
  'graphic tee', 'tee', 't-shirt', 'tank top', 'tank', 'corset top', 'polo', 'blouse', 'shirt', 'sweater', 'knit',
  'hoodie', 'bodysuit', 'cami', 'top',
].map(noun => ({ noun, pattern: new RegExp(`\\b${noun.replace('-', '[- ]')}\\b`, 'i') }));

/** Nouns that take a plural verb ("the boots echo"). */
const PLURAL_NOUNS = /\b(?:boots|pumps|sneakers|sandals|loafers|heels|flats|mules|trainers|runners|shoes|jeans|trousers|shorts|pants|leggings)$/;

/**
 * The garment noun of an item ("the tote", "the knee boots"); the full name when none is found.
 * English puts the head noun last, so the match ending latest wins ("Dress Pants" → pants),
 * and among matches ending at the same place the longer one ("Knee Boots" → knee boots).
 */
const NOUN_CACHE = new Map<string, string>();
export const nounOf = (i: Pick<EngineItem, 'name'>): string => {
  let noun = NOUN_CACHE.get(i.name);
  if (noun === undefined) {
    let best: { noun: string; end: number } | null = null;
    for (const n of NOUNS) {
      const m = n.pattern.exec(i.name);
      if (!m) continue;
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && n.noun.length > best.noun.length)) best = { noun: n.noun, end };
    }
    noun = best?.noun ?? i.name.toLowerCase();
    NOUN_CACHE.set(i.name, noun);
  }
  return noun;
};
/** Print words, as written in item names; multi-word prints first. */
const PRINT_WORD = /\b(animal print|polka dot|leopard|cheetah|zebra|tiger|snakeskin|snake|python|croc|floral|paisley|plaid|tartan|gingham|houndstooth|check(?:ed)?|stripe[ds]?|camo(?:uflage)?|tie[- ]dye|abstract)\b/i;

/**
 * The detail word for a label: the print word for a bold print, else the
 * accent colour word as the name spells it ("emerald" for green). Null for
 * neutrals, defaulted colours, or when the name holds no such word.
 */
const DETAIL_CACHE = new WeakMap<EngineItem, string | null>();
function detailOf(i: EngineItem): string | null {
  if (DETAIL_CACHE.has(i)) return DETAIL_CACHE.get(i) ?? null;
  let detail: string | null = null;
  if (i.attrs.patternScale === 'bold') detail = PRINT_WORD.exec(i.name)?.[1].toLowerCase() ?? null;
  if (!detail && isAccent(i)) {
    const words = i.name.toLowerCase().match(/[a-z]+/g) ?? [];
    detail = words.find(w => colorFamilyOf(w) === i.attrs.colorFamily) ?? null;
  }
  // Never double a word the noun already holds (a fallback noun is the whole name).
  if (detail && new RegExp(`\\b${detail}\\b`).test(nounOf(i))) detail = null;
  DETAIL_CACHE.set(i, detail);
  return detail;
}

/** "the red pumps", "the leopard skirt"; neutrals keep the bare noun ("the tote"). */
const label = (i: EngineItem) => {
  const detail = detailOf(i);
  return detail ? `the ${detail} ${nounOf(i)}` : `the ${nounOf(i)}`;
};
/** The bare noun, for notes that already name the colour. */
const bareLabel = (i: EngineItem) => `the ${nounOf(i)}`;
const isPlural = (i: EngineItem) => PLURAL_NOUNS.test(nounOf(i));
const verb = (i: EngineItem, singular: string, plural: string) => (isPlural(i) ? plural : singular);

/** Neutral colour group; beige and brown read as one warm neutral. Null for metallics, which go with anything. */
function neutralGroup(i: EngineItem): string | null {
  const { colorFamily } = i.attrs;
  if (colorFamily === 'metallic') return null;
  return colorFamily === 'beige' || colorFamily === 'brown' ? 'warm' : colorFamily;
}

/** False only when the colour family was a default, not read from the item. */
const colourKnown = (i: EngineItem) => i.attrs.colorKnown !== false;
const isAccent = (i: EngineItem) => colourKnown(i) && !i.attrs.isNeutral && i.attrs.colorFamily !== 'metallic';
const isNeutralPiece = (i: EngineItem) => colourKnown(i) && i.attrs.isNeutral && i.attrs.colorFamily !== 'metallic';

/** Distinct values in order; outfits have a handful of pieces, so a scan beats a Set. */
const distinct = <T>(values: T[]): T[] => {
  const out: T[] = [];
  for (const v of values) if (!out.includes(v)) out.push(v);
  return out;
};

const joinAnd = (words: string[]) =>
  words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;

const groupWord = (group: string) => (group === 'warm' ? 'warm neutral' : group);

const TEXTURE_WORDS: Record<Texture, string> = {
  knit: 'knit',
  denim: 'denim',
  leather: 'leather',
  suede: 'suede',
  silk_satin: 'satin',
  cotton: 'cotton',
  wool_tailored: 'wool',
  sheer_lace: 'lace',
  technical: 'technical fabric',
  sequin_embellished: 'sequins',
  fur_shearling: 'faux fur',
  other: 'other',
};

const knownTexture = (i: EngineItem): Texture | null =>
  i.attrs.texture && i.attrs.texture !== 'other' ? i.attrs.texture : null;

const realMetal = (i: EngineItem): 'gold' | 'silver' | null =>
  i.attrs.metal === 'gold' || i.attrs.metal === 'silver' ? i.attrs.metal : null;

/** Colour group of a piece: its neutral group or accent family; null for metallics. */
export const colourGroup = (i: EngineItem): string | null => (isAccent(i) ? i.attrs.colorFamily : neutralGroup(i));

export const isStatementPiece = (i: EngineItem) =>
  i.attrs.role === 'statement' || i.attrs.statement || i.attrs.patternScale === 'bold';

// ── bridge ──────────────────────────────────────────────────────────────────

type Match = (piece: EngineItem, other: EngineItem) => string | null;

/** Where a metal shows: bags, shoes, statement pieces and metallics (the metal rule's test). */
const isProminentMetal = (i: EngineItem) =>
  i.category === 'accessories' || i.category === 'footwear' || isStatementPiece(i) || i.attrs.colorFamily === 'metallic';

const MATCHES: Match[] = [
  // A repeated accent colour is the strongest echo.
  (p, o) =>
    isAccent(p) && isAccent(o) && p.attrs.colorFamily === o.attrs.colorFamily
      ? `${bareLabel(p)} ${verb(p, 'repeats', 'repeat')} the ${p.attrs.colorFamily} of ${bareLabel(o)}`
      : null,
  // Plain cotton is the default cloth, and smooth leather the default for shoes
  // and bags, so repeating either is not an intentional echo.
  (p, o) => {
    const t = knownTexture(p);
    return t && t !== 'cotton' && t !== 'leather' && t === knownTexture(o)
      ? `${label(p)} ${verb(p, 'echoes', 'echo')} the ${TEXTURE_WORDS[t]} of ${label(o)}`
      : null;
  },
  (p, o) => {
    if (!isNeutralPiece(p) || !isNeutralPiece(o)) return null;
    const g = neutralGroup(p);
    if (!g || g !== neutralGroup(o)) return null;
    const shade = g === 'warm' ? 'warm tone' : g;
    return `${label(p)} ${verb(p, 'repeats', 'repeat')} the ${shade} of ${label(o)}`;
  },
  // Metal last, and only where it shows on both pieces.
  (p, o) => {
    const m = realMetal(p);
    return m && m === realMetal(o) && isProminentMetal(p) && isProminentMetal(o)
      ? `${label(p)} ${verb(p, 'repeats', 'repeat')} the ${m} of ${label(o)}`
      : null;
  },
];

/** The bag or shoes repeat a colour, texture or metal already in the look. */
export const bridgeRule: StyleRule = outfit => {
  const bridges = bridgePiecesOf(outfit);
  if (bridges.length === 0) return NONE;
  const clothes = clothesOf(outfit);
  for (const match of MATCHES) {
    for (const piece of bridges) {
      // Garments first; the other bridge piece (bag with shoes) last.
      const others = clothes.concat(bridges.filter(b => b !== piece));
      for (const other of others) {
        const note = match(piece, other);
        if (note) return { points: BRIDGE_POINTS, note };
      }
    }
  }
  return { points: NO_BRIDGE_POINTS };
};

// ── palette ─────────────────────────────────────────────────────────────────

const MAX_CLOTHES_NEUTRALS = 2;
/** Shoes and a bag may add one more neutral to the two in the clothes. */
const MAX_NEUTRALS = 3;
const MAX_ACCENTS = 3;

/** 1 primary neutral + 1 secondary neutral + 2–3 accents; metallics act as neutrals. */
export const paletteRule: StyleRule = outfit => {
  const pieces = piecesOf(outfit);
  const groupsOf = (items: EngineItem[]) =>
    distinct(items.filter(isNeutralPiece).map(neutralGroup).filter((g): g is string => g !== null));
  const clothesNeutrals = groupsOf(clothesOf(outfit));
  const neutrals = groupsOf(pieces);
  const accents = distinct(pieces.filter(isAccent).map(i => i.attrs.colorFamily));
  if (clothesNeutrals.length > MAX_CLOTHES_NEUTRALS || neutrals.length > MAX_NEUTRALS || accents.length > MAX_ACCENTS) {
    return { points: -12 };
  }
  const neutralWords = neutrals.map(groupWord);
  let note: string;
  if (accents.length === 0) {
    note = neutrals.length === 1 ? `a tonal ${neutralWords[0]} palette` : `a ${joinAnd(neutralWords)} palette`;
  } else if (accents.length === 1 && neutrals.length === 0) {
    note = `a tonal ${accents[0]} palette`;
  } else {
    note = neutrals.length === 0 ? `${joinAnd(accents)} together` : `${joinAnd(accents)} against ${joinAnd(neutralWords)}`;
  }
  return { points: 8, note };
};

// ── one statement ───────────────────────────────────────────────────────────

/** Exactly one focal point (print, colour pop, statement piece), or none when the look is tonal. */
export const statementRule: StyleRule = outfit => {
  const pieces = piecesOf(outfit);
  const statements = pieces.filter(isStatementPiece);
  if (statements.length === 1) return { points: 8, note: `one focal point, ${label(statements[0])}` };
  if (statements.length >= 2) return { points: -12 };
  // Without a statement, the look must be tonal: neutrals only, or a single colour throughout.
  const accents = distinct(pieces.filter(isAccent).map(i => i.attrs.colorFamily));
  const neutrals = distinct(pieces.filter(isNeutralPiece).map(neutralGroup));
  if (accents.length === 0) return { points: 8, note: neutrals.length <= 1 ? 'a quiet tonal look' : 'a quiet neutral look' };
  if (accents.length === 1 && neutrals.length === 0) return { points: 8, note: 'a quiet tonal look' };
  return NONE;
};

// ── proportion ──────────────────────────────────────────────────────────────

const isLoose = (i: EngineItem) => i.attrs.silhouette === 'relaxed' || i.attrs.silhouette === 'oversized';
const isVolumeBottom = (i: EngineItem) => i.attrs.length === 'long' || isLoose(i);

/** One fitted piece with one relaxed piece, or a cropped top over a long or full bottom. */
export const proportionRule: StyleRule = outfit => {
  const clothes = clothesOf(outfit);
  const first = clothes.find(i => i.attrs.silhouette === 'fitted' || isLoose(i));
  if (first) {
    const counterpart = clothes.find(i => i !== first && (first.attrs.silhouette === 'fitted' ? isLoose(i) : i.attrs.silhouette === 'fitted'));
    if (counterpart) {
      const describe = (i: EngineItem) => `the ${i.attrs.silhouette} ${nounOf(i)}`;
      return { points: 8, note: `${describe(first)} ${verb(first, 'balances', 'balance')} ${describe(counterpart)}` };
    }
  }
  const croppedTop = outfit.core.find(i => i.category === 'tops' && i.attrs.length === 'cropped');
  const fullBottom = outfit.core.find(i => i.category === 'bottoms' && isVolumeBottom(i));
  if (croppedTop && fullBottom) {
    return { points: 8, note: `${label(croppedTop)} ${verb(croppedTop, 'sits', 'sit')} over ${label(fullBottom)}` };
  }
  const oversized = clothes.filter(i => i.attrs.silhouette === 'oversized').length;
  const longLayer = outfit.outerwear?.attrs.length === 'long';
  if (oversized >= 2 && !longLayer) return { points: -8 };
  return NONE;
};

// ── texture ─────────────────────────────────────────────────────────────────

const MAX_TEXTURES = 3;

/** About three textures at most. Smooth leather is the default for shoes and bags, so it adds no texture there. */
export const textureRule: StyleRule = outfit => {
  const clothes = clothesOf(outfit).map(knownTexture);
  const extras = bridgePiecesOf(outfit)
    .map(knownTexture)
    .filter(t => t !== 'leather');
  const known = clothes.concat(extras).filter((t): t is Texture => t !== null);
  if (known.length < 2) return NONE;
  const textures = distinct(known);
  if (textures.length > MAX_TEXTURES) return { points: -8 };
  if (textures.length === 1) return { points: 4 };
  return { points: 4, note: `${TEXTURE_WORDS[textures[0]]} against ${TEXTURE_WORDS[textures[1]]}` };
};

// ── shoe weight ─────────────────────────────────────────────────────────────

/** Textures that give a look enough weight to carry heavy shoes. */
const WEIGHTY_TEXTURES: ReadonlySet<Texture> = new Set(['leather', 'denim', 'knit', 'wool_tailored', 'fur_shearling', 'suede']);

/** Shoe weight matches the bottom's volume: heavy with wide, long or chunky; light with dresses, skirts and slim cuts. */
export const shoeWeightRule: StyleRule = outfit => {
  const shoes = outfit.footwear;
  const weight = shoes?.attrs.visualWeight;
  const lower = outfit.core.find(i => i.category === 'bottoms' || i.category === 'dresses' || i.category === 'outfit_set');
  if (!shoes || !weight || !lower || (!lower.attrs.silhouette && !lower.attrs.length)) return NONE;

  const clothes = clothesOf(outfit);
  const chunkyKnit = outfit.core.some(i => i.category === 'tops' && i.attrs.texture === 'knit' && isLoose(i));
  const high = isVolumeBottom(lower) || chunkyKnit;
  const slim = !high && (lower.attrs.silhouette === 'fitted' || lower.category === 'dresses' || /skirt/i.test(lower.name));

  if (weight === 'heavy' && high) {
    return { points: 6, note: `${label(shoes)} ${verb(shoes, 'carries', 'carry')} the volume of ${label(lower)}` };
  }
  if (weight === 'light' && slim) {
    return { points: 6, note: `${label(shoes)} ${verb(shoes, 'keeps', 'keep')} ${label(lower)} light` };
  }
  if (weight === 'medium' && !high && !slim) {
    return { points: 6, note: `${label(shoes)} ${verb(shoes, 'suits', 'suit')} ${label(lower)}` };
  }
  if (weight === 'heavy' && slim) {
    const weighty = clothes.some(
      i => i.attrs.visualWeight === 'heavy' || (i.attrs.texture !== undefined && WEIGHTY_TEXTURES.has(i.attrs.texture)),
    );
    if (!weighty) return { points: -4 };
  }
  return NONE;
};

// ── metal ───────────────────────────────────────────────────────────────────

/** One metal family across bag, shoes and jewellery; gold and silver statements clash. */
export const metalRule: StyleRule = outfit => {
  const metalled = piecesOf(outfit).filter(i => realMetal(i) !== null);
  const families = distinct(metalled.map(realMetal));
  if (families.length === 1 && metalled.length >= 2) {
    const shown = [...outfit.accessories, ...(outfit.footwear ? [outfit.footwear] : []), ...clothesOf(outfit)].filter(i =>
      metalled.includes(i),
    );
    return { points: 4, note: `${families[0]} on ${label(shown[0])} and ${label(shown[1])}` };
  }
  if (families.length > 1) {
    const prominent = metalled.filter(isProminentMetal);
    if (distinct(prominent.map(realMetal)).length > 1) return { points: -6 };
  }
  return NONE;
};

// ── hero print ──────────────────────────────────────────────────────────────

/** One hero print sits with solids: a single bold print and every other core piece solid. */
export const heroPrintRule: StyleRule = outfit => {
  const bold = piecesOf(outfit).filter(i => i.attrs.patternScale === 'bold');
  if (bold.length !== 1) return NONE;
  const othersSolid = outfit.core.every(i => i === bold[0] || i.attrs.patternScale === 'solid');
  return othersSolid ? { points: 4, note: 'one print against solids' } : NONE;
};

// ── aesthetic coherence ─────────────────────────────────────────────────────

export const AESTHETIC_CLASH_POINTS = -30;
export const AESTHETIC_MATCH_POINTS = 4;

/** Moods that clash: sporty with glam, romantic or classic tailoring; street with romantic or glam. */
const CLASHES: ReadonlyArray<[Aesthetic, Aesthetic]> = [
  ['sporty', 'glam'],
  ['sporty', 'romantic'],
  ['sporty', 'classic'],
  ['street', 'romantic'],
  ['street', 'glam'],
];

/** Moods that sit well together. Pairs in neither list are neutral. */
const COMPATIBLE: ReadonlyArray<[Aesthetic, Aesthetic]> = [
  ['classic', 'minimal'],
  ['classic', 'preppy'],
  ['classic', 'glam'],
  ['minimal', 'preppy'],
  ['minimal', 'edgy'],
  ['minimal', 'street'],
  ['edgy', 'street'],
  ['edgy', 'glam'],
  ['sporty', 'street'],
  ['romantic', 'boho'],
  ['romantic', 'glam'],
];

const pairIn = (pairs: ReadonlyArray<[Aesthetic, Aesthetic]>, a: Aesthetic, b: Aesthetic) =>
  pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/**
 * One mood per look. A clash between any two tagged pieces is a strong
 * penalty; a look whose tagged pieces share or suit one mood gets a small
 * bonus. Pieces without an aesthetic tag are ignored, so untagged looks score 0.
 */
export const aestheticRule: StyleRule = outfit => {
  const moods = distinct(
    piecesOf(outfit)
      .map(i => i.attrs.aesthetic)
      .filter((a): a is Aesthetic => !!a),
  );
  if (moods.length === 0) return NONE;
  for (let i = 0; i < moods.length; i += 1) {
    for (let j = i + 1; j < moods.length; j += 1) {
      if (pairIn(CLASHES, moods[i], moods[j])) return { points: AESTHETIC_CLASH_POINTS };
    }
  }
  const tagged = piecesOf(outfit).filter(i => !!i.attrs.aesthetic).length;
  if (tagged < 2) return NONE;
  if (moods.length === 1) return { points: AESTHETIC_MATCH_POINTS, note: `one ${moods[0]} mood throughout` };
  const allCompatible = moods.every((a, i) => moods.every((b, j) => i === j || pairIn(COMPATIBLE, a, b)));
  return allCompatible ? { points: AESTHETIC_MATCH_POINTS } : NONE;
};

// ── all rules ───────────────────────────────────────────────────────────────

/** Rules in note order: the most specific note first. */
export const STYLE_RULES: ReadonlyArray<StyleRule> = [
  bridgeRule,
  proportionRule,
  shoeWeightRule,
  statementRule,
  heroPrintRule,
  metalRule,
  textureRule,
  paletteRule,
  aestheticRule,
];

export function styleTerms(outfit: Outfit, req: DayRequirement): { points: number; notes: string[] } {
  let points = 0;
  const notes: string[] = [];
  for (const rule of STYLE_RULES) {
    const r = rule(outfit, req);
    points += r.points;
    if (r.note && r.points > 0) notes.push(r.note);
  }
  return { points, notes };
}
