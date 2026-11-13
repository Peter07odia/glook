/**
 * Synthetic regression wardrobe for versatile formality and week variety.
 *
 * Mirrors the tagging pattern of real vision-categorised wardrobes: tagged
 * items list many mixed occasions (jeans tagged casual through evening), and
 * about a quarter of items have no categorisation at all (name and category
 * only). No real user data; names are generic.
 *
 * Tagged items also carry model style fields (silhouette, length, texture,
 * visualWeight, metal, role) at stylistVersion 2. Shoes and bags give only
 * the fields that apply to them; the rest falls back to heuristics. Only
 * style fields are given, so formality and warmth still come from the tags.
 */
import type { SavedWardrobeItem } from '../../../../services/searchItemToWardrobeService';
import type { StylistAttributes } from '../../types';

type Category = NonNullable<SavedWardrobeItem['category_type']>;

interface Tags {
  color: string;
  materials: string[];
  occasions: string[];
  seasons: string[];
  styles: string[];
  pattern?: string;
  style?: Partial<Pick<StylistAttributes, 'silhouette' | 'length' | 'texture' | 'visualWeight' | 'metal' | 'role'>>;
}

let counter = 0;
const nextId = () => `mo-${String(++counter).padStart(3, '0')}`;

function tagged(name: string, category: Category, tags: Tags): SavedWardrobeItem {
  const id = nextId();
  return {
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
        status: 'complete',
        categoryType: category,
        genderTarget: 'female',
        colors: { primary: tags.color },
        materials: tags.materials,
        patterns: [tags.pattern ?? 'solid'],
        occasions: tags.occasions,
        seasons: tags.seasons,
        styles: tags.styles,
        fitType: 'regular',
        ...(tags.style ? { stylist: { ...tags.style, confidence: 0.9, stylistVersion: 2 } } : {}),
      },
    },
  } as SavedWardrobeItem;
}

/** No categorisation at all: what an item looks like before (or without) vision tagging. */
function untagged(name: string, category: Category): SavedWardrobeItem {
  const id = nextId();
  return {
    id,
    membership_id: `m-${id}`,
    is_favorite: false,
    name,
    image_url: `https://example.test/${id}.jpg`,
    source_type: 'user_upload',
    category_type: category,
    gender_target: 'unknown',
  } as SavedWardrobeItem;
}

const ALL_SEASONS = ['spring', 'summer', 'fall', 'winter'];
const MILD = ['spring', 'fall'];
const COOL = ['fall', 'winter'];
const WARM = ['spring', 'summer'];
const EVENING = ['evening', 'formal', 'party', 'wedding', 'date'];

export const MULTI_OCCASION_WARDROBE: SavedWardrobeItem[] = [
  // ── shoes (9) ───────────────────────────────────────────────────────────
  untagged('Chunky White Sneakers', 'footwear'),
  untagged('Grey Runner Sneakers', 'footwear'),
  tagged('Black Leather Combat Boots', 'footwear', {
    color: 'black', materials: ['leather'], occasions: ['casual', 'street', 'weekend'], seasons: COOL, styles: ['edgy', 'casual'],
    style: { texture: 'leather', visualWeight: 'heavy', metal: 'silver', role: 'base' },
  }),
  tagged('Brown Suede Knee Boots', 'footwear', {
    color: 'brown', materials: ['suede'], occasions: ['work', 'casual', 'date', 'evening'], seasons: COOL, styles: ['classic', 'chic'],
    style: { texture: 'suede', visualWeight: 'heavy', metal: 'none', role: 'base' },
  }),
  tagged('Black Pointed Pumps', 'footwear', {
    color: 'black', materials: ['leather'], occasions: ['work', 'business', 'evening', 'date', 'party'], seasons: ALL_SEASONS, styles: ['classic'],
    style: { texture: 'leather', visualWeight: 'light', metal: 'none', role: 'base' },
  }),
  tagged('Nude Slingback Pumps', 'footwear', {
    color: 'nude', materials: ['patent leather'], occasions: ['work', 'date', 'evening', 'party'], seasons: ALL_SEASONS, styles: ['classic', 'chic'],
    style: { texture: 'leather', visualWeight: 'light', metal: 'gold', role: 'base' },
  }),
  tagged('Red Pointed Pumps', 'footwear', {
    color: 'red', materials: ['suede'], occasions: ['evening', 'party', 'date', 'work'], seasons: ALL_SEASONS, styles: ['glamorous'],
    style: { texture: 'suede', visualWeight: 'light', metal: 'none', role: 'statement' },
  }),
  tagged('Gold Heeled Sandals', 'footwear', {
    color: 'gold', materials: ['metallic leather'], occasions: ['evening', 'party', 'wedding', 'date', 'formal'], seasons: WARM, styles: ['glamorous'],
    style: { texture: 'leather', visualWeight: 'light', metal: 'gold', role: 'statement' },
  }),
  tagged('Black Strappy Heeled Sandals', 'footwear', {
    color: 'black', materials: ['leather'], occasions: ['evening', 'party', 'wedding', 'date', 'formal'], seasons: WARM, styles: ['glamorous', 'chic'],
    style: { texture: 'leather', visualWeight: 'light', metal: 'gold', role: 'base' },
  }),

  // ── tops (8) ────────────────────────────────────────────────────────────
  tagged('Black Band Graphic Tee', 'tops', {
    color: 'black', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual', 'streetwear'], pattern: 'graphic',
    style: { silhouette: 'relaxed', length: 'regular', texture: 'cotton', visualWeight: 'medium', metal: 'none', role: 'statement' },
  }),
  tagged('White Slogan Graphic Tee', 'tops', {
    color: 'white', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual'], pattern: 'graphic',
    style: { silhouette: 'regular', length: 'regular', texture: 'cotton', visualWeight: 'medium', metal: 'none', role: 'statement' },
  }),
  tagged('Grey Vintage Graphic Tee', 'tops', {
    color: 'grey', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual', 'vintage'], pattern: 'graphic',
    style: { silhouette: 'relaxed', length: 'regular', texture: 'cotton', visualWeight: 'medium', metal: 'none', role: 'base' },
  }),
  tagged('Ivory Lace Blouse', 'tops', {
    color: 'ivory', materials: ['lace'], occasions: ['date', 'evening', 'party', 'work'], seasons: MILD, styles: ['romantic'],
    style: { silhouette: 'regular', length: 'regular', texture: 'sheer_lace', visualWeight: 'light', metal: 'none', role: 'statement' },
  }),
  tagged('Black Corset Top', 'tops', {
    color: 'black', materials: ['satin'], occasions: ['evening', 'party', 'date'], seasons: ALL_SEASONS, styles: ['glamorous'],
    style: { silhouette: 'fitted', length: 'cropped', texture: 'silk_satin', visualWeight: 'light', metal: 'none', role: 'statement' },
  }),
  tagged('Cream Cropped Knit Polo', 'tops', {
    color: 'cream', materials: ['knit'], occasions: ['casual', 'date'], seasons: MILD, styles: ['preppy', 'casual'],
    style: { silhouette: 'fitted', length: 'cropped', texture: 'knit', visualWeight: 'light', metal: 'gold', role: 'base' },
  }),
  untagged('Ribbed Tank Top', 'tops'),
  tagged('White Poplin Shirt', 'tops', {
    color: 'white', materials: ['cotton poplin'], occasions: ['work', 'casual', 'business'], seasons: ALL_SEASONS, styles: ['classic', 'minimalist'],
    style: { silhouette: 'relaxed', length: 'regular', texture: 'cotton', visualWeight: 'light', metal: 'none', role: 'base' },
  }),

  // ── bottoms (7: 4 jeans, 3 skirts) ──────────────────────────────────────
  tagged('Black Skinny Jeans', 'bottoms', {
    color: 'black', materials: ['denim'], occasions: ['casual', 'date', 'party', 'evening'], seasons: ALL_SEASONS, styles: ['casual', 'edgy'],
    style: { silhouette: 'fitted', length: 'regular', texture: 'denim', visualWeight: 'medium', metal: 'silver', role: 'base' },
  }),
  tagged('Light Wash Mom Jeans', 'bottoms', {
    color: 'light wash', materials: ['denim'], occasions: ['casual', 'weekend'], seasons: ALL_SEASONS, styles: ['casual', 'vintage'],
    style: { silhouette: 'relaxed', length: 'regular', texture: 'denim', visualWeight: 'medium', metal: 'none', role: 'base' },
  }),
  tagged('Dark Wash Straight Jeans', 'bottoms', {
    color: 'dark wash', materials: ['denim'], occasions: ['casual', 'work', 'date'], seasons: ALL_SEASONS, styles: ['casual', 'classic'],
    style: { silhouette: 'regular', length: 'regular', texture: 'denim', visualWeight: 'medium', metal: 'none', role: 'base' },
  }),
  untagged('Wide Leg Jeans', 'bottoms'),
  tagged('Black Leather Mini Skirt', 'bottoms', {
    color: 'black', materials: ['leather'], occasions: ['date', 'party', 'evening', 'casual'], seasons: COOL, styles: ['edgy'],
    style: { silhouette: 'fitted', length: 'regular', texture: 'leather', visualWeight: 'medium', metal: 'silver', role: 'statement' },
  }),
  untagged('Notched Mini Skirt', 'bottoms'),
  untagged('Mesh Ruffled Mini Skirt', 'bottoms'),

  // ── dresses (9) ─────────────────────────────────────────────────────────
  tagged('Camel Knit Midi Dress', 'dresses', {
    color: 'camel', materials: ['knit'], occasions: ['casual', 'work', 'date', 'evening'], seasons: COOL, styles: ['classic', 'minimalist'],
    style: { silhouette: 'fitted', length: 'long', texture: 'knit', visualWeight: 'medium', metal: 'none', role: 'base' },
  }),
  tagged('Silver Sequin Mini Dress', 'dresses', {
    color: 'silver', materials: ['sequin', 'polyester'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
    style: { silhouette: 'fitted', length: 'regular', texture: 'sequin_embellished', visualWeight: 'light', metal: 'silver', role: 'statement' },
  }),
  tagged('Black Bandage Dress', 'dresses', {
    color: 'black', materials: ['rayon', 'spandex'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
    style: { silhouette: 'fitted', length: 'regular', texture: 'other', visualWeight: 'medium', metal: 'none', role: 'statement' },
  }),
  tagged('Emerald Satin Slip Dress', 'dresses', {
    color: 'emerald', materials: ['satin'], occasions: ['evening', 'date', 'party'], seasons: WARM, styles: ['romantic', 'glamorous'],
    style: { silhouette: 'regular', length: 'long', texture: 'silk_satin', visualWeight: 'light', metal: 'none', role: 'statement' },
  }),
  tagged('Yellow Floral Sundress', 'dresses', {
    color: 'yellow', materials: ['cotton'], occasions: ['casual', 'beach', 'vacation'], seasons: ['summer'], styles: ['boho', 'casual'], pattern: 'floral',
    style: { silhouette: 'relaxed', length: 'regular', texture: 'cotton', visualWeight: 'light', metal: 'none', role: 'statement' },
  }),
  tagged('Blue Denim Shirt Dress', 'dresses', {
    color: 'blue', materials: ['denim'], occasions: ['casual', 'work', 'weekend'], seasons: MILD, styles: ['casual'],
    style: { silhouette: 'regular', length: 'regular', texture: 'denim', visualWeight: 'medium', metal: 'silver', role: 'base' },
  }),
  untagged('Twist Front Maxi Dress', 'dresses'),
  untagged('Slip Midi Dress', 'dresses'),
  untagged('Square Neck Mini Dress', 'dresses'),

  // ── outerwear (4) ───────────────────────────────────────────────────────
  tagged('Black Leather Jacket', 'outerwear', {
    color: 'black', materials: ['leather'], occasions: ['casual', 'date', 'evening', 'party'], seasons: MILD, styles: ['edgy'],
    style: { silhouette: 'fitted', length: 'cropped', texture: 'leather', visualWeight: 'heavy', metal: 'silver', role: 'layer' },
  }),
  tagged('Camel Trench Coat', 'outerwear', {
    color: 'camel', materials: ['cotton gabardine'], occasions: ['work', 'casual', 'travel'], seasons: MILD, styles: ['classic'],
    style: { silhouette: 'relaxed', length: 'long', texture: 'cotton', visualWeight: 'medium', metal: 'none', role: 'layer' },
  }),
  tagged('Light Wash Denim Jacket', 'outerwear', {
    color: 'light wash', materials: ['denim'], occasions: ['casual', 'weekend'], seasons: MILD, styles: ['casual'],
    style: { silhouette: 'regular', length: 'regular', texture: 'denim', visualWeight: 'medium', metal: 'silver', role: 'layer' },
  }),
  tagged('Cream Faux Fur Jacket', 'outerwear', {
    color: 'cream', materials: ['faux fur'], occasions: ['evening', 'party', 'formal', 'date'], seasons: COOL, styles: ['glamorous'],
    style: { silhouette: 'oversized', length: 'regular', texture: 'fur_shearling', visualWeight: 'heavy', metal: 'none', role: 'layer' },
  }),

  // ── bags and accessories (7) ────────────────────────────────────────────
  tagged('Gold Chain Clutch', 'accessories', {
    color: 'gold', materials: ['metal'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
    style: { texture: 'other', visualWeight: 'light', metal: 'gold', role: 'statement' },
  }),
  tagged('Black Satin Clutch', 'accessories', {
    color: 'black', materials: ['satin'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['classic'],
    style: { texture: 'silk_satin', visualWeight: 'light', metal: 'gold', role: 'base' },
  }),
  tagged('Tan Suede Shoulder Bag', 'accessories', {
    color: 'tan', materials: ['suede'], occasions: ['casual', 'work', 'date', 'evening'], seasons: ALL_SEASONS, styles: ['classic', 'boho'],
    style: { texture: 'suede', visualWeight: 'medium', metal: 'gold', role: 'base' },
  }),
  tagged('Black Canvas Tote', 'accessories', {
    color: 'black', materials: ['canvas'], occasions: ['casual', 'work', 'travel'], seasons: ALL_SEASONS, styles: ['casual', 'minimalist'],
    style: { texture: 'cotton', visualWeight: 'heavy', metal: 'silver', role: 'base' },
  }),
  tagged('Brown Leather Crossbody Bag', 'accessories', {
    color: 'brown', materials: ['leather'], occasions: ['casual', 'weekend', 'travel'], seasons: ALL_SEASONS, styles: ['casual'],
    style: { texture: 'leather', visualWeight: 'medium', metal: 'gold', role: 'base' },
  }),
  tagged('Tortoiseshell Sunglasses', 'accessories', {
    color: 'brown', materials: ['acetate'], occasions: ['casual', 'beach', 'travel'], seasons: WARM, styles: ['classic'],
    style: { texture: 'other', visualWeight: 'light', metal: 'gold', role: 'base' },
  }),
  untagged('Black Cat Eye Sunglasses', 'accessories'),
];
