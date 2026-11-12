/**
 * Fixture wardrobes for the Gem evaluation set.
 *
 * `items` is what the app would load for a user; `truth` is the hand-labelled
 * ground truth the auditor grades against. Stored tags are written to agree
 * with the truth, so later phases can test attribute heuristics against it.
 */
import type { SavedWardrobeItem } from '../../../../services/searchItemToWardrobeService';
import type { WardrobeCategory } from '../../../planner/types';
import type { Activity, ColorFamily, EffectiveGender, Level, StylistAttributes, StylistItem } from '../../types';

export interface FixtureWardrobe {
  id: 'female-full' | 'male-full' | 'female-sparse' | 'male-sparse' | 'mixed-untagged' | 'large';
  userGender: 'male' | 'female';
  /** What the app would load. */
  items: SavedWardrobeItem[];
  /** Hand-labelled ground truth, keyed by item id. */
  truth: Map<string, StylistItem>;
}

type Target = NonNullable<SavedWardrobeItem['gender_target']>;

interface RowOptions {
  materials?: string[];
  pattern?: 'small' | 'bold';
  patternName?: string;
  statement?: boolean;
  coverage?: StylistAttributes['coverage'];
  activity?: Activity;
  /** Stored gender_target; defaults to the wardrobe's gender. */
  target?: Target;
  /** Truth gender when the stored target is 'unknown'. */
  truthGender?: EffectiveGender;
}

/** [colour, noun, category, formality, warmth, options] — name is "<Colour> <noun>". */
type Row = [string, string, WardrobeCategory, Level, Level, RowOptions?];

/** colour name -> [family, value, neutral] */
const COLORS: Record<string, [ColorFamily, StylistAttributes['colorValue'], boolean]> = {
  white: ['white', 'light', true],
  ivory: ['white', 'light', true],
  cream: ['white', 'light', true],
  black: ['black', 'dark', true],
  navy: ['blue', 'dark', true],
  'light blue': ['blue', 'light', false],
  blue: ['blue', 'mid', false],
  'medium wash': ['blue', 'mid', true],
  'light wash': ['blue', 'light', true],
  'dark wash': ['blue', 'dark', true],
  grey: ['grey', 'mid', true],
  charcoal: ['grey', 'dark', true],
  camel: ['beige', 'mid', true],
  beige: ['beige', 'light', true],
  nude: ['beige', 'light', true],
  khaki: ['beige', 'mid', true],
  tan: ['brown', 'mid', true],
  brown: ['brown', 'dark', true],
  olive: ['green', 'mid', false],
  emerald: ['green', 'dark', false],
  pink: ['pink', 'light', false],
  red: ['red', 'mid', false],
  burgundy: ['red', 'dark', false],
  yellow: ['yellow', 'light', false],
  gold: ['metallic', 'mid', false],
  silver: ['metallic', 'light', false],
};

const OCCASIONS_BY_FORMALITY: Record<Level, string[]> = {
  1: ['workout'],
  2: ['casual', 'weekend'],
  3: ['work', 'date'],
  4: ['work', 'business'],
  5: ['formal', 'evening', 'wedding'],
};
const SEASONS_BY_WARMTH: Record<Level, string[]> = {
  1: ['summer'],
  2: ['spring', 'summer'],
  3: ['spring', 'fall'],
  4: ['fall', 'winter'],
  5: ['winter'],
};
const STYLES_BY_FORMALITY: Record<Level, string[]> = {
  1: ['sporty'],
  2: ['casual'],
  3: ['smart casual'],
  4: ['classic'],
  5: ['classic'],
};

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());

function build(
  idPrefix: string,
  gender: 'male' | 'female',
  rows: Row[],
): { items: SavedWardrobeItem[]; truth: Map<string, StylistItem> } {
  const items: SavedWardrobeItem[] = [];
  const truth = new Map<string, StylistItem>();

  rows.forEach(([color, noun, category, formality, warmth, opts = {}], index) => {
    const id = `${idPrefix}-${String(index + 1).padStart(3, '0')}`;
    const name = `${titleCase(color)} ${noun}`;
    const palette = COLORS[color];
    if (!palette) throw new Error(`Unknown fixture colour: ${color}`);
    const [colorFamily, colorValue, isNeutral] = palette;
    const activity = opts.activity ?? 'everyday';
    const target: Target = opts.target ?? gender;
    const effectiveGender: EffectiveGender = target === 'unknown' ? opts.truthGender ?? 'unknown' : target;
    const patternScale = opts.pattern ?? 'solid';
    const statement = opts.statement ?? patternScale === 'bold';

    const occasions = activity === 'athletic' ? ['workout'] : OCCASIONS_BY_FORMALITY[formality];
    const styles = activity === 'athletic' ? ['sporty'] : statement && formality >= 4 ? ['glamorous'] : STYLES_BY_FORMALITY[formality];

    items.push({
      id,
      membership_id: `m-${id}`,
      is_favorite: false,
      name,
      image_url: `https://example.test/${id}.jpg`,
      source_type: 'user_upload',
      category_type: category,
      gender_target: target,
      style_attributes: {
        categorization: {
          status: 'complete',
          categoryType: category,
          genderTarget: target,
          colors: { primary: color },
          materials: opts.materials ?? [],
          patterns: [opts.patternName ?? 'solid'],
          occasions,
          seasons: SEASONS_BY_WARMTH[warmth],
          styles,
          fitType: 'regular',
        },
      },
    });

    truth.set(id, {
      id,
      name,
      category,
      attrs: {
        formality,
        warmth,
        colorFamily,
        colorValue,
        isNeutral,
        patternScale,
        statement,
        coverage: opts.coverage ?? 'medium',
        activity,
        effectiveGender,
        source: 'override',
      },
    });
  });

  return { items, truth };
}

const FEMALE_FULL_ROWS: Row[] = [
  // tops (12)
  ['white', 'Cotton T-Shirt', 'tops', 2, 2, { materials: ['cotton'] }],
  ['ivory', 'Sleeveless Shell Top', 'tops', 3, 1, { materials: ['crepe'] }],
  ['navy', 'Striped Breton Long-Sleeve Tee', 'tops', 2, 3, { materials: ['cotton'], pattern: 'small', patternName: 'striped' }],
  ['white', 'Silk Blouse', 'tops', 4, 2, { materials: ['silk'] }],
  ['light blue', 'Oxford Shirt', 'tops', 3, 3, { materials: ['cotton'] }],
  ['pink', 'Cropped Knit Top', 'tops', 2, 2, { materials: ['knit'], coverage: 'low' }],
  ['cream', 'Cable-Knit Sweater', 'tops', 2, 4, { materials: ['wool'], coverage: 'high' }],
  ['camel', 'Merino Turtleneck', 'tops', 3, 4, { materials: ['merino wool'], coverage: 'high' }],
  ['black', 'Fine-Knit Cardigan', 'tops', 3, 4, { materials: ['wool'] }],
  ['navy', 'Wrap Blouse', 'tops', 3, 3, { materials: ['viscose'] }],
  ['black', 'Seamless Sports Bra', 'tops', 1, 1, { materials: ['nylon', 'spandex'], activity: 'athletic', coverage: 'low' }],
  ['burgundy', 'Velvet Blouse', 'tops', 4, 3, { materials: ['velvet'], statement: true }],
  // bottoms (8, two skirts)
  ['medium wash', 'Straight-Leg Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['black', 'Tailored Trousers', 'bottoms', 4, 3, { materials: ['wool blend'] }],
  ['ivory', 'Linen Wide-Leg Trousers', 'bottoms', 3, 1, { materials: ['linen'] }],
  ['black', 'Pleated Midi Skirt', 'bottoms', 3, 2, { materials: ['polyester'] }],
  ['beige', 'Linen Shorts', 'bottoms', 2, 1, { materials: ['linen'] }],
  ['grey', 'Wool Pencil Skirt', 'bottoms', 4, 4, { materials: ['wool'] }],
  ['black', 'Athletic Leggings', 'bottoms', 1, 2, { materials: ['nylon', 'spandex'], activity: 'athletic' }],
  ['charcoal', 'Wool-Blend Trousers', 'bottoms', 3, 4, { materials: ['wool blend'] }],
  // dresses (5)
  ['yellow', 'Floral Sundress', 'dresses', 2, 1, { materials: ['cotton'], pattern: 'bold', patternName: 'floral' }],
  ['navy', 'Sheath Dress', 'dresses', 4, 2, { materials: ['crepe'] }],
  ['emerald', 'Satin Evening Gown', 'dresses', 5, 2, { materials: ['satin'], statement: true, coverage: 'high' }],
  ['grey', 'Knit Sweater Dress', 'dresses', 3, 4, { materials: ['knit'] }],
  ['red', 'Cocktail Dress', 'dresses', 5, 2, { materials: ['crepe'], statement: true }],
  // outerwear (5)
  ['black', 'Wool Coat', 'outerwear', 4, 4, { materials: ['wool'], coverage: 'high' }],
  ['camel', 'Trench Coat', 'outerwear', 3, 3, { materials: ['cotton gabardine'] }],
  ['black', 'Leather Moto Jacket', 'outerwear', 2, 3, { materials: ['leather'] }],
  ['navy', 'Puffer Jacket', 'outerwear', 2, 5, { materials: ['nylon', 'down'], coverage: 'high' }],
  ['light wash', 'Denim Jacket', 'outerwear', 2, 2, { materials: ['denim'] }],
  // footwear (7)
  ['black', 'Pointed Pumps', 'footwear', 4, 2, { materials: ['leather'] }],
  ['nude', 'Strappy Heeled Sandals', 'footwear', 5, 1, { materials: ['leather'] }],
  ['black', 'Ballet Flats', 'footwear', 3, 2, { materials: ['leather'] }],
  ['white', 'Leather Sneakers', 'footwear', 2, 2, { materials: ['leather'] }],
  ['brown', 'Leather Ankle Boots', 'footwear', 3, 4, { materials: ['leather'] }],
  ['tan', 'Leather Sandals', 'footwear', 2, 1, { materials: ['leather'] }],
  ['black', 'Knee-High Boots', 'footwear', 3, 5, { materials: ['leather'] }],
  // accessories (3)
  ['black', 'Leather Tote Bag', 'accessories', 3, 3, { materials: ['leather'] }],
  ['gold', 'Hoop Earrings', 'accessories', 4, 3, { materials: ['metal'] }],
  ['pink', 'Silk Floral Scarf', 'accessories', 3, 2, { materials: ['silk'], pattern: 'small', patternName: 'floral' }],
];

const MALE_FULL_ROWS: Row[] = [
  // tops (14)
  ['white', 'Crew-Neck T-Shirt', 'tops', 2, 2, { materials: ['cotton'] }],
  ['black', 'Crew-Neck T-Shirt', 'tops', 2, 2, { materials: ['cotton'] }],
  ['grey', 'Athletic Training Tee', 'tops', 1, 2, { materials: ['polyester'], activity: 'athletic' }],
  ['navy', 'Polo Shirt', 'tops', 2, 2, { materials: ['cotton pique'] }],
  ['white', 'Oxford Dress Shirt', 'tops', 4, 3, { materials: ['cotton'] }],
  ['light blue', 'Dress Shirt', 'tops', 4, 3, { materials: ['cotton'] }],
  ['pink', 'Oxford Button-Down', 'tops', 3, 3, { materials: ['cotton'] }],
  ['olive', 'Linen Camp-Collar Shirt', 'tops', 2, 1, { materials: ['linen'] }],
  ['grey', 'Merino Crewneck Sweater', 'tops', 3, 4, { materials: ['merino wool'] }],
  ['navy', 'Cable-Knit Sweater', 'tops', 2, 4, { materials: ['wool'] }],
  ['charcoal', 'Fine-Knit Turtleneck', 'tops', 4, 4, { materials: ['merino wool'], coverage: 'high' }],
  ['blue', 'Chambray Shirt', 'tops', 3, 3, { materials: ['cotton chambray'] }],
  ['black', 'Pullover Hoodie', 'tops', 2, 4, { materials: ['cotton fleece'] }],
  ['burgundy', 'Quarter-Zip Sweater', 'tops', 3, 4, { materials: ['wool'] }],
  // bottoms (9)
  ['dark wash', 'Slim Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['light wash', 'Relaxed Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['khaki', 'Chinos', 'bottoms', 3, 3, { materials: ['cotton twill'] }],
  ['navy', 'Chinos', 'bottoms', 3, 3, { materials: ['cotton twill'] }],
  ['charcoal', 'Wool Dress Trousers', 'bottoms', 4, 4, { materials: ['wool'] }],
  ['grey', 'Flannel Trousers', 'bottoms', 4, 4, { materials: ['wool flannel'] }],
  ['black', 'Athletic Joggers', 'bottoms', 1, 3, { materials: ['polyester'], activity: 'athletic' }],
  ['beige', 'Linen Shorts', 'bottoms', 2, 1, { materials: ['linen'] }],
  ['black', 'Tailored Trousers', 'bottoms', 4, 3, { materials: ['wool blend'] }],
  // outfit set (1)
  ['navy', 'Two-Piece Suit', 'outfit_set', 5, 3, { materials: ['wool'] }],
  // outerwear (5)
  ['charcoal', 'Wool Overcoat', 'outerwear', 4, 4, { materials: ['wool'], coverage: 'high' }],
  ['black', 'Puffer Jacket', 'outerwear', 2, 5, { materials: ['nylon', 'down'], coverage: 'high' }],
  ['tan', 'Trench Coat', 'outerwear', 3, 3, { materials: ['cotton gabardine'] }],
  ['brown', 'Suede Bomber Jacket', 'outerwear', 2, 3, { materials: ['suede'] }],
  ['navy', 'Rain Shell Jacket', 'outerwear', 2, 2, { materials: ['nylon'] }],
  // footwear (7)
  ['black', 'Leather Oxfords', 'footwear', 5, 2, { materials: ['leather'] }],
  ['brown', 'Leather Derby Shoes', 'footwear', 4, 2, { materials: ['leather'] }],
  ['brown', 'Suede Loafers', 'footwear', 3, 2, { materials: ['suede'] }],
  ['white', 'Leather Sneakers', 'footwear', 2, 2, { materials: ['leather'] }],
  ['brown', 'Chelsea Boots', 'footwear', 3, 4, { materials: ['leather'] }],
  ['grey', 'Suede Sneakers', 'footwear', 2, 2, { materials: ['suede'] }],
  ['tan', 'Leather Sandals', 'footwear', 2, 1, { materials: ['leather'] }],
  // accessories (4)
  ['navy', 'Silk Tie', 'accessories', 4, 3, { materials: ['silk'] }],
  ['brown', 'Leather Belt', 'accessories', 3, 3, { materials: ['leather'] }],
  ['black', 'Leather Dress Belt', 'accessories', 4, 3, { materials: ['leather'] }],
  ['silver', 'Steel Watch', 'accessories', 3, 3, { materials: ['steel'] }],
];

const FEMALE_SPARSE_ROWS: Row[] = [
  ['white', 'Cotton Tee', 'tops', 2, 2, { materials: ['cotton'] }],
  ['grey', 'Crewneck Sweater', 'tops', 2, 4, { materials: ['wool'] }],
  ['black', 'Button-Up Shirt', 'tops', 3, 3, { materials: ['cotton'] }],
  ['medium wash', 'Skinny Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['black', 'Straight Trousers', 'bottoms', 3, 3, { materials: ['polyester'] }],
  ['black', 'Jersey Midi Dress', 'dresses', 3, 2, { materials: ['jersey'] }],
  ['white', 'Canvas Sneakers', 'footwear', 2, 2, { materials: ['canvas'] }],
  ['black', 'Ankle Boots', 'footwear', 3, 4, { materials: ['leather'] }],
];

const MALE_SPARSE_ROWS: Row[] = [
  ['white', 'Crew-Neck Tee', 'tops', 2, 2, { materials: ['cotton'] }],
  ['navy', 'Zip Hoodie', 'tops', 2, 4, { materials: ['cotton fleece'] }],
  ['grey', 'Flannel Shirt', 'tops', 2, 4, { materials: ['cotton flannel'], pattern: 'small', patternName: 'plaid' }],
  ['light blue', 'Oxford Shirt', 'tops', 3, 3, { materials: ['cotton'] }],
  ['dark wash', 'Straight Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['khaki', 'Slim Chinos', 'bottoms', 3, 3, { materials: ['cotton twill'] }],
  ['white', 'Low-Top Sneakers', 'footwear', 2, 2, { materials: ['leather'] }],
  ['brown', 'Leather Work Boots', 'footwear', 2, 4, { materials: ['leather'] }],
];

const MIXED_UNTAGGED_ROWS: Row[] = [
  // tagged men's items (12)
  ['white', 'Oxford Shirt', 'tops', 3, 3, { materials: ['cotton'] }],
  ['navy', 'Crewneck Sweater', 'tops', 3, 4, { materials: ['wool'] }],
  ['grey', 'Crew-Neck T-Shirt', 'tops', 2, 2, { materials: ['cotton'] }],
  ['black', 'Polo Shirt', 'tops', 2, 2, { materials: ['cotton pique'] }],
  ['light blue', 'Button-Down Shirt', 'tops', 3, 3, { materials: ['cotton'] }],
  ['dark wash', 'Slim Jeans', 'bottoms', 2, 3, { materials: ['denim'] }],
  ['khaki', 'Chinos', 'bottoms', 3, 3, { materials: ['cotton twill'] }],
  ['navy', 'Chinos', 'bottoms', 3, 3, { materials: ['cotton twill'] }],
  ['grey', 'Wool Trousers', 'bottoms', 3, 4, { materials: ['wool'] }],
  ['brown', 'Leather Loafers', 'footwear', 3, 2, { materials: ['leather'] }],
  ['white', 'Leather Sneakers', 'footwear', 2, 2, { materials: ['leather'] }],
  ['navy', 'Bomber Jacket', 'outerwear', 2, 3, { materials: ['nylon'] }],
  // untagged unisex items (2)
  ['grey', 'Crewneck Sweatshirt', 'tops', 2, 4, { materials: ['cotton fleece'], target: 'unknown', truthGender: 'unisex' }],
  ['black', 'Leather Belt', 'accessories', 3, 3, { materials: ['leather'], target: 'unknown', truthGender: 'unisex' }],
  // untagged women's garments (6)
  ['black', 'Pleated Midi Skirt', 'bottoms', 3, 2, { materials: ['polyester'], target: 'unknown', truthGender: 'female' }],
  ['black', 'Block Heels', 'footwear', 4, 2, { materials: ['leather'], target: 'unknown', truthGender: 'female' }],
  ['cream', 'Ruffled Blouse', 'tops', 3, 2, { materials: ['chiffon'], target: 'unknown', truthGender: 'female' }],
  [
    'pink',
    'Floral Wrap Dress',
    'dresses',
    3,
    2,
    { materials: ['viscose'], pattern: 'bold', patternName: 'floral', target: 'unknown', truthGender: 'female' },
  ],
  ['nude', 'Pointed Pumps', 'footwear', 4, 2, { materials: ['leather'], target: 'unknown', truthGender: 'female' }],
  [
    'pink',
    'Silk Camisole',
    'tops',
    3,
    1,
    { materials: ['silk'], coverage: 'low', target: 'unknown', truthGender: 'female' },
  ],
];

/** `large` repeats the female-full patterns in other colours: 3 full copies + the first 30 rows again. */
const LARGE_COLORS = ['navy', 'olive', 'burgundy', 'camel'];
function largeRows(): Row[] {
  const rows: Row[] = [];
  LARGE_COLORS.forEach((color, copy) => {
    const source = copy < 3 ? FEMALE_FULL_ROWS : FEMALE_FULL_ROWS.slice(0, 30);
    for (const [baseColor, noun, category, formality, warmth, opts] of source) {
      // Keep the base colour when it already matches, by swapping to the next colour.
      const next = baseColor === color ? LARGE_COLORS[(copy + 1) % LARGE_COLORS.length] : color;
      rows.push([next, `${noun} No. ${copy + 1}`, category, formality, warmth, opts]);
    }
  });
  return rows;
}

function wardrobe(id: FixtureWardrobe['id'], prefix: string, gender: 'male' | 'female', rows: Row[]): FixtureWardrobe {
  return { id, userGender: gender, ...build(prefix, gender, rows) };
}

export const FIXTURE_WARDROBES: FixtureWardrobe[] = [
  wardrobe('female-full', 'ff', 'female', FEMALE_FULL_ROWS),
  wardrobe('male-full', 'mf', 'male', MALE_FULL_ROWS),
  wardrobe('female-sparse', 'fs', 'female', FEMALE_SPARSE_ROWS),
  wardrobe('male-sparse', 'ms', 'male', MALE_SPARSE_ROWS),
  wardrobe('mixed-untagged', 'mu', 'male', MIXED_UNTAGGED_ROWS),
  wardrobe('large', 'lg', 'female', largeRows()),
];

export function getFixtureWardrobe(id: FixtureWardrobe['id']): FixtureWardrobe {
  const found = FIXTURE_WARDROBES.find(w => w.id === id);
  if (!found) throw new Error(`Unknown fixture wardrobe: ${id}`);
  return found;
}
