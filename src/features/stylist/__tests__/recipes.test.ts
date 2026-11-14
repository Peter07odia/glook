import { RECIPE_IDS, recipeOf } from '../engine/recipes';
import type { EngineItem, Outfit } from '../engine/engineItem';
import type { StylistAttributes } from '../types';
import type { WardrobeCategory } from '../../planner/types';

const ATTRS: StylistAttributes = {
  formality: 3,
  warmth: 3,
  colorFamily: 'black',
  colorValue: 'dark',
  isNeutral: true,
  patternScale: 'solid',
  statement: false,
  coverage: 'medium',
  activity: 'everyday',
  effectiveGender: 'unisex',
  source: 'heuristic',
};

const item = (name: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): EngineItem => ({
  id: name,
  name,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
});

const look = (core: EngineItem[], outerwear?: EngineItem, footwear = item('Loafers', 'footwear')): Outfit => ({
  core,
  footwear,
  ...(outerwear ? { outerwear } : {}),
  accessories: [],
});

const white = { colorFamily: 'white' as const, colorValue: 'light' as const };
const red = { colorFamily: 'red' as const, isNeutral: false, statement: true };

describe('recipeOf', () => {
  it('has eight recipes', () => {
    expect(RECIPE_IDS).toHaveLength(8);
  });

  it('tonal monochrome: every garment and the shoes in one colour', () => {
    expect(recipeOf(look([item('Black Knit', 'tops'), item('Black Trousers', 'bottoms')]))).toBe('tonal-monochrome');
  });

  it('unknown-colour pieces never make a look tonal', () => {
    const unknown = { colorFamily: 'grey' as const, colorKnown: false };
    expect(
      recipeOf(look([item('Grey Knit', 'tops', { colorFamily: 'grey' }), item('Mystery Trousers', 'bottoms', unknown)], undefined, item('Grey Loafers', 'footwear', { colorFamily: 'grey' }))),
    ).not.toBe('tonal-monochrome');
  });

  it('structured layer with denim or wide-leg', () => {
    const blazer = item('Grey Blazer', 'outerwear', { colorFamily: 'grey', role: 'layer', texture: 'wool_tailored' });
    const jeans = item('Blue Jeans', 'bottoms', { colorFamily: 'blue', texture: 'denim' });
    expect(recipeOf(look([item('White Tee', 'tops', white), jeans], blazer))).toBe('structured-layer-denim');
    const wide = item('Wide Leg Trousers', 'bottoms', { colorFamily: 'grey', silhouette: 'relaxed' });
    expect(recipeOf(look([item('White Shirt', 'tops', white), wide], blazer))).toBe('structured-layer-denim');
  });

  it('tee or tank with a colour-pop bottom', () => {
    expect(recipeOf(look([item('White Ribbed Tank', 'tops', white), item('Red Skirt', 'bottoms', red)]))).toBe('tee-colour-pop');
  });

  it('trench or long coat over a dress', () => {
    const trench = item('Camel Trench Coat', 'outerwear', { colorFamily: 'brown', length: 'long', role: 'layer' });
    expect(recipeOf(look([item('Green Dress', 'dresses', { colorFamily: 'green', isNeutral: false })], trench))).toBe('long-layer-dress');
  });

  it('knit with a leather or satin skirt', () => {
    expect(
      recipeOf(look([item('White Knit Sweater', 'tops', { ...white, texture: 'knit' }), item('Black Leather Skirt', 'bottoms', { texture: 'leather' })])),
    ).toBe('knit-skirt');
  });

  it('silk or satin top with tailored trousers', () => {
    expect(
      recipeOf(look([item('Ivory Silk Blouse', 'tops', { ...white, texture: 'silk_satin' }), item('Navy Tailored Trousers', 'bottoms', { colorFamily: 'blue', texture: 'wool_tailored' })])),
    ).toBe('silk-tailored');
  });

  it('co-ord set', () => {
    expect(recipeOf(look([item('Pink Suede Set', 'outfit_set', { colorFamily: 'pink', isNeutral: false })]))).toBe('co-ord');
  });

  it('statement coat as the outfit', () => {
    const coat = item('Leopard Coat', 'outerwear', { patternScale: 'bold', role: 'layer' });
    expect(recipeOf(look([item('Black Top', 'tops'), item('Blue Jeans', 'bottoms', { colorFamily: 'blue', texture: 'denim' })], coat))).toBe('statement-coat');
  });

  it('free when no recipe fits', () => {
    expect(recipeOf(look([item('Red Top', 'tops', red), item('Grey Skirt', 'bottoms', { colorFamily: 'grey' })]))).toBe('free');
  });
});
