/**
 * Synthetic regression wardrobe for versatile formality and week variety.
 *
 * Mirrors the tagging pattern of real vision-categorised wardrobes: tagged
 * items list many mixed occasions (jeans tagged casual through evening), and
 * about a quarter of items have no categorisation at all (name and category
 * only). No real user data; names are generic.
 */
import type { SavedWardrobeItem } from '../../../../services/searchItemToWardrobeService';

type Category = NonNullable<SavedWardrobeItem['category_type']>;

interface Tags {
  color: string;
  materials: string[];
  occasions: string[];
  seasons: string[];
  styles: string[];
  pattern?: string;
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
  }),
  tagged('Brown Suede Knee Boots', 'footwear', {
    color: 'brown', materials: ['suede'], occasions: ['work', 'casual', 'date', 'evening'], seasons: COOL, styles: ['classic', 'chic'],
  }),
  tagged('Black Pointed Pumps', 'footwear', {
    color: 'black', materials: ['leather'], occasions: ['work', 'business', 'evening', 'date', 'party'], seasons: ALL_SEASONS, styles: ['classic'],
  }),
  tagged('Nude Slingback Pumps', 'footwear', {
    color: 'nude', materials: ['patent leather'], occasions: ['work', 'date', 'evening', 'party'], seasons: ALL_SEASONS, styles: ['classic', 'chic'],
  }),
  tagged('Red Pointed Pumps', 'footwear', {
    color: 'red', materials: ['suede'], occasions: ['evening', 'party', 'date', 'work'], seasons: ALL_SEASONS, styles: ['glamorous'],
  }),
  tagged('Gold Heeled Sandals', 'footwear', {
    color: 'gold', materials: ['metallic leather'], occasions: ['evening', 'party', 'wedding', 'date', 'formal'], seasons: WARM, styles: ['glamorous'],
  }),
  tagged('Black Strappy Heeled Sandals', 'footwear', {
    color: 'black', materials: ['leather'], occasions: ['evening', 'party', 'wedding', 'date', 'formal'], seasons: WARM, styles: ['glamorous', 'chic'],
  }),

  // ── tops (8) ────────────────────────────────────────────────────────────
  tagged('Black Band Graphic Tee', 'tops', {
    color: 'black', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual', 'streetwear'], pattern: 'graphic',
  }),
  tagged('White Slogan Graphic Tee', 'tops', {
    color: 'white', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual'], pattern: 'graphic',
  }),
  tagged('Grey Vintage Graphic Tee', 'tops', {
    color: 'grey', materials: ['cotton'], occasions: ['casual'], seasons: ALL_SEASONS, styles: ['casual', 'vintage'], pattern: 'graphic',
  }),
  tagged('Ivory Lace Blouse', 'tops', {
    color: 'ivory', materials: ['lace'], occasions: ['date', 'evening', 'party', 'work'], seasons: MILD, styles: ['romantic'],
  }),
  tagged('Black Corset Top', 'tops', {
    color: 'black', materials: ['satin'], occasions: ['evening', 'party', 'date'], seasons: ALL_SEASONS, styles: ['glamorous'],
  }),
  tagged('Cream Cropped Knit Polo', 'tops', {
    color: 'cream', materials: ['knit'], occasions: ['casual', 'date'], seasons: MILD, styles: ['preppy', 'casual'],
  }),
  untagged('Ribbed Tank Top', 'tops'),
  tagged('White Poplin Shirt', 'tops', {
    color: 'white', materials: ['cotton poplin'], occasions: ['work', 'casual', 'business'], seasons: ALL_SEASONS, styles: ['classic', 'minimalist'],
  }),

  // ── bottoms (7: 4 jeans, 3 skirts) ──────────────────────────────────────
  tagged('Black Skinny Jeans', 'bottoms', {
    color: 'black', materials: ['denim'], occasions: ['casual', 'date', 'party', 'evening'], seasons: ALL_SEASONS, styles: ['casual', 'edgy'],
  }),
  tagged('Light Wash Mom Jeans', 'bottoms', {
    color: 'light wash', materials: ['denim'], occasions: ['casual', 'weekend'], seasons: ALL_SEASONS, styles: ['casual', 'vintage'],
  }),
  tagged('Dark Wash Straight Jeans', 'bottoms', {
    color: 'dark wash', materials: ['denim'], occasions: ['casual', 'work', 'date'], seasons: ALL_SEASONS, styles: ['casual', 'classic'],
  }),
  untagged('Wide Leg Jeans', 'bottoms'),
  tagged('Black Leather Mini Skirt', 'bottoms', {
    color: 'black', materials: ['leather'], occasions: ['date', 'party', 'evening', 'casual'], seasons: COOL, styles: ['edgy'],
  }),
  untagged('Notched Mini Skirt', 'bottoms'),
  untagged('Mesh Ruffled Mini Skirt', 'bottoms'),

  // ── dresses (9) ─────────────────────────────────────────────────────────
  tagged('Camel Knit Midi Dress', 'dresses', {
    color: 'camel', materials: ['knit'], occasions: ['casual', 'work', 'date', 'evening'], seasons: COOL, styles: ['classic', 'minimalist'],
  }),
  tagged('Silver Sequin Mini Dress', 'dresses', {
    color: 'silver', materials: ['sequin', 'polyester'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
  }),
  tagged('Black Bandage Dress', 'dresses', {
    color: 'black', materials: ['rayon', 'spandex'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
  }),
  tagged('Emerald Satin Slip Dress', 'dresses', {
    color: 'emerald', materials: ['satin'], occasions: ['evening', 'date', 'party'], seasons: WARM, styles: ['romantic', 'glamorous'],
  }),
  tagged('Yellow Floral Sundress', 'dresses', {
    color: 'yellow', materials: ['cotton'], occasions: ['casual', 'beach', 'vacation'], seasons: ['summer'], styles: ['boho', 'casual'], pattern: 'floral',
  }),
  tagged('Blue Denim Shirt Dress', 'dresses', {
    color: 'blue', materials: ['denim'], occasions: ['casual', 'work', 'weekend'], seasons: MILD, styles: ['casual'],
  }),
  untagged('Twist Front Maxi Dress', 'dresses'),
  untagged('Slip Midi Dress', 'dresses'),
  untagged('Square Neck Mini Dress', 'dresses'),

  // ── outerwear (4) ───────────────────────────────────────────────────────
  tagged('Black Leather Jacket', 'outerwear', {
    color: 'black', materials: ['leather'], occasions: ['casual', 'date', 'evening', 'party'], seasons: MILD, styles: ['edgy'],
  }),
  tagged('Camel Trench Coat', 'outerwear', {
    color: 'camel', materials: ['cotton gabardine'], occasions: ['work', 'casual', 'travel'], seasons: MILD, styles: ['classic'],
  }),
  tagged('Light Wash Denim Jacket', 'outerwear', {
    color: 'light wash', materials: ['denim'], occasions: ['casual', 'weekend'], seasons: MILD, styles: ['casual'],
  }),
  tagged('Cream Faux Fur Jacket', 'outerwear', {
    color: 'cream', materials: ['faux fur'], occasions: ['evening', 'party', 'formal', 'date'], seasons: COOL, styles: ['glamorous'],
  }),

  // ── bags and accessories (7) ────────────────────────────────────────────
  tagged('Gold Chain Clutch', 'accessories', {
    color: 'gold', materials: ['metal'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['glamorous'],
  }),
  tagged('Black Satin Clutch', 'accessories', {
    color: 'black', materials: ['satin'], occasions: EVENING, seasons: ALL_SEASONS, styles: ['classic'],
  }),
  tagged('Tan Suede Shoulder Bag', 'accessories', {
    color: 'tan', materials: ['suede'], occasions: ['casual', 'work', 'date', 'evening'], seasons: ALL_SEASONS, styles: ['classic', 'boho'],
  }),
  tagged('Black Canvas Tote', 'accessories', {
    color: 'black', materials: ['canvas'], occasions: ['casual', 'work', 'travel'], seasons: ALL_SEASONS, styles: ['casual', 'minimalist'],
  }),
  tagged('Brown Leather Crossbody Bag', 'accessories', {
    color: 'brown', materials: ['leather'], occasions: ['casual', 'weekend', 'travel'], seasons: ALL_SEASONS, styles: ['casual'],
  }),
  tagged('Tortoiseshell Sunglasses', 'accessories', {
    color: 'brown', materials: ['acetate'], occasions: ['casual', 'beach', 'travel'], seasons: WARM, styles: ['classic'],
  }),
  untagged('Black Cat Eye Sunglasses', 'accessories'),
];
