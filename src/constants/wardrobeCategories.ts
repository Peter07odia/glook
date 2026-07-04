import type { CategoryType } from '../services/itemCategorizationService';

export type WardrobeCategoryIcon =
  | 'stack'
  | 't-shirt'
  | 'pants'
  | 'dress'
  | 'coat-hanger'
  | 'sneaker'
  | 'handbag';

export interface WardrobeCategoryOption {
  type: CategoryType;
  label: string;
  icon: WardrobeCategoryIcon;
  description: string;
}

export const WARDROBE_CATEGORY_OPTIONS: WardrobeCategoryOption[] = [
  {
    type: 'outfit_set',
    label: 'Sets',
    icon: 'stack',
    description: 'Coordinated tops and bottoms sold together',
  },
  {
    type: 'tops',
    label: 'Tops',
    icon: 't-shirt',
    description: 'Shirts, t-shirts, blouses, sweaters',
  },
  {
    type: 'bottoms',
    label: 'Bottoms',
    icon: 'pants',
    description: 'Pants, jeans, skirts, shorts',
  },
  {
    type: 'dresses',
    label: 'Dresses',
    icon: 'dress',
    description: 'One-piece dresses and gowns',
  },
  {
    type: 'outerwear',
    label: 'Outerwear',
    icon: 'coat-hanger',
    description: 'Jackets, coats, blazers, cardigans',
  },
  {
    type: 'footwear',
    label: 'Footwear',
    icon: 'sneaker',
    description: 'Shoes, boots, sneakers, sandals',
  },
  {
    type: 'accessories',
    label: 'Accessories',
    icon: 'handbag',
    description: 'Bags, belts, jewelry, hats, scarves',
  },
];

export const WARDROBE_FILTERS = [
  { id: 'all', label: 'All Items', categoryType: undefined },
  ...WARDROBE_CATEGORY_OPTIONS.map(({ type, label }) => ({
    id: type === 'footwear' ? 'shoes' : type,
    label: type === 'footwear' ? 'Shoes' : label,
    categoryType: type,
  })),
];
