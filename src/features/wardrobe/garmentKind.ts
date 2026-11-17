/**
 * The kind of a garment within its wardrobe category: a jumpsuit within
 * one-pieces, boots within shoes, a skirt within bottoms. Categories are the
 * outfit slots; kinds are what people name when they ask for a piece
 * ("style me in a jumpsuit", "with heels"). Accessories have their own kinds
 * in accessoryKind.ts.
 *
 * An item can have several kinds ("strappy heeled sandals" are sandals and
 * heels). Kinds come from the name and the shop's category first; the photo
 * analysis is a fallback only, because on-model photos often describe a
 * different garment in the shot (jeans photographed with a "bandage top").
 */
import type { WardrobeCategory } from '../planner/types';

export type GarmentKind =
  | 'dress' | 'gown' | 'jumpsuit' | 'romper'
  | 'boots' | 'heels' | 'sandals' | 'sneakers' | 'flats' | 'loafers' | 'mules'
  | 'jeans' | 'trousers' | 'skirt' | 'shorts' | 'leggings'
  | 'blouse' | 'tshirt' | 'sweater' | 'hoodie' | 'tank' | 'corset' | 'bodysuit' | 'crop_top'
  | 'blazer' | 'jacket' | 'coat' | 'cardigan' | 'vest';

/** Each kind's category and the words that name it, checked against lower-cased text. */
const KINDS: ReadonlyArray<{ kind: GarmentKind; category: WardrobeCategory; label: string; pattern: RegExp }> = [
  { kind: 'jumpsuit', category: 'dresses', label: 'jumpsuit', pattern: /\b(jump ?suits?|catsuits?|boiler ?suits?|unitards?|overalls|dungarees)\b/ },
  { kind: 'romper', category: 'dresses', label: 'romper', pattern: /\b(rompers?|playsuits?)\b/ },
  { kind: 'gown', category: 'dresses', label: 'gown', pattern: /\bgowns?\b/ },
  { kind: 'dress', category: 'dresses', label: 'dress', pattern: /\b(dress(es)?|sundress(es)?)\b/ },

  { kind: 'boots', category: 'footwear', label: 'boots', pattern: /\b(boots?|booties?)\b/ },
  { kind: 'heels', category: 'footwear', label: 'heels', pattern: /\b(heels?|heeled|stilettos?|pumps?|slingbacks?|kitten)\b/ },
  { kind: 'sandals', category: 'footwear', label: 'sandals', pattern: /\b(sandals?|slides?|flip[- ]?flops?|espadrilles?)\b/ },
  { kind: 'sneakers', category: 'footwear', label: 'sneakers', pattern: /\b(sneakers?|trainers?|running shoes?)\b/ },
  { kind: 'flats', category: 'footwear', label: 'flats', pattern: /\b(flats|ballet|ballerinas?)\b/ },
  { kind: 'loafers', category: 'footwear', label: 'loafers', pattern: /\b(loafers?|oxfords|brogues?|moccasins?|derbys?)\b/ },
  { kind: 'mules', category: 'footwear', label: 'mules', pattern: /\b(mules?|clogs?)\b/ },

  { kind: 'jeans', category: 'bottoms', label: 'jeans', pattern: /\bjeans?\b/ },
  { kind: 'leggings', category: 'bottoms', label: 'leggings', pattern: /\bleggings?\b/ },
  { kind: 'shorts', category: 'bottoms', label: 'shorts', pattern: /\bshorts\b/ },
  { kind: 'skirt', category: 'bottoms', label: 'skirt', pattern: /\b(skirts?|skorts?)\b/ },
  { kind: 'trousers', category: 'bottoms', label: 'trousers', pattern: /\b(trousers?|pants|chinos?|slacks|joggers?|culottes|capris?)\b/ },

  { kind: 'corset', category: 'tops', label: 'corset top', pattern: /\b(corsets?|bustiers?)\b/ },
  { kind: 'bodysuit', category: 'tops', label: 'bodysuit', pattern: /\bbodysuits?\b/ },
  { kind: 'crop_top', category: 'tops', label: 'crop top', pattern: /\bcrop(ped)? tops?\b/ },
  { kind: 'tshirt', category: 'tops', label: 't-shirt', pattern: /\b(t-?shirts?|tees?)\b/ },
  { kind: 'hoodie', category: 'tops', label: 'hoodie', pattern: /\b(hoodies?|hooded)\b/ },
  { kind: 'sweater', category: 'tops', label: 'sweater', pattern: /\b(sweaters?|jumpers?|pullovers?|sweatshirts?|knit tops?)\b/ },
  { kind: 'tank', category: 'tops', label: 'tank or cami', pattern: /\b(tanks?|camis?|camisoles?|tube tops?)\b/ },
  { kind: 'blouse', category: 'tops', label: 'blouse or shirt', pattern: /\b(blouses?|(?<!t-)(?<!t )shirts?)\b/ },

  { kind: 'blazer', category: 'outerwear', label: 'blazer', pattern: /\bblazers?\b/ },
  { kind: 'cardigan', category: 'outerwear', label: 'cardigan', pattern: /\bcardigans?\b/ },
  { kind: 'vest', category: 'outerwear', label: 'vest', pattern: /\b(vests?|gilets?)\b/ },
  { kind: 'coat', category: 'outerwear', label: 'coat', pattern: /\b(coats?|trench(es)?|overcoats?|parkas?)\b/ },
  { kind: 'jacket', category: 'outerwear', label: 'jacket', pattern: /\b(jackets?|bombers?|shackets?|windbreakers?|puffers?)\b/ },
];

export const GARMENT_KINDS: readonly GarmentKind[] = KINDS.map(k => k.kind);

const BY_KIND = new Map(KINDS.map(k => [k.kind, k]));

export const isGarmentKind = (value: unknown): value is GarmentKind =>
  typeof value === 'string' && BY_KIND.has(value as GarmentKind);

export const garmentKindCategory = (kind: GarmentKind): WardrobeCategory => BY_KIND.get(kind)!.category;

export const garmentKindLabel = (kind: GarmentKind): string => BY_KIND.get(kind)!.label;

/** Kinds named in a text, limited to one category. */
export function garmentKindsFromText(text: string | null | undefined, category: WardrobeCategory): GarmentKind[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  return KINDS.filter(k => k.category === category && k.pattern.test(lower)).map(k => k.kind);
}

interface KindSource {
  name?: string | null;
  style_attributes?: {
    catalog?: { category?: unknown } | null;
    categorization?: { detectedSubCategory?: unknown } | null;
    ai_analysis?: { subCategory?: unknown } | null;
  } | null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);

/**
 * The item's kinds within its resolved category. Name and shop category win;
 * the photo analysis counts only when they name nothing.
 */
export function garmentKindsOf(item: KindSource, category: WardrobeCategory): GarmentKind[] {
  const attrs = item.style_attributes;
  const primary = [text(item.name), text(attrs?.catalog?.category)].filter(Boolean).join(' ');
  const fromPrimary = garmentKindsFromText(primary, category);
  if (fromPrimary.length) return fromPrimary;
  const sub = text(attrs?.categorization?.detectedSubCategory) ?? text(attrs?.ai_analysis?.subCategory);
  return garmentKindsFromText(sub, category);
}
