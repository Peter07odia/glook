/**
 * The colours a wardrobe item can be tagged with, in picker order (neutrals,
 * then around the colour wheel). Each shade belongs to one of the 13 colour
 * families the wardrobe filter and Gem's styling rules use, so a navy item
 * filters as blue and a burgundy one as red.
 */
export type WardrobeColorFamily =
  | 'black' | 'white' | 'grey' | 'beige' | 'brown' | 'blue' | 'green'
  | 'red' | 'pink' | 'yellow' | 'orange' | 'purple' | 'metallic';

export interface WardrobeShade {
  value: string;
  label: string;
  hex: string;
  family: WardrobeColorFamily | null;
}

export const WARDROBE_SHADES: readonly WardrobeShade[] = [
  { value: 'black', label: 'Black', hex: '#111111', family: 'black' },
  { value: 'charcoal', label: 'Charcoal', hex: '#3F4247', family: 'grey' },
  { value: 'grey', label: 'Grey', hex: '#8E9197', family: 'grey' },
  { value: 'white', label: 'White', hex: '#FFFFFF', family: 'white' },
  { value: 'ivory', label: 'Ivory', hex: '#F6F0E1', family: 'white' },
  { value: 'cream', label: 'Cream', hex: '#EFE3C8', family: 'beige' },
  { value: 'beige', label: 'Beige', hex: '#D9C5A6', family: 'beige' },
  { value: 'khaki', label: 'Khaki', hex: '#BBAE85', family: 'beige' },
  { value: 'camel', label: 'Camel', hex: '#C19A6B', family: 'beige' },
  { value: 'tan', label: 'Tan', hex: '#B38B63', family: 'beige' },
  { value: 'brown', label: 'Brown', hex: '#79553D', family: 'brown' },
  { value: 'navy', label: 'Navy', hex: '#1F2A4D', family: 'blue' },
  { value: 'blue', label: 'Blue', hex: '#2F5FD0', family: 'blue' },
  { value: 'light blue', label: 'Light blue', hex: '#A7C7EA', family: 'blue' },
  { value: 'denim', label: 'Denim', hex: '#5A7BA5', family: 'blue' },
  { value: 'olive', label: 'Olive', hex: '#6B6B32', family: 'green' },
  { value: 'green', label: 'Green', hex: '#2E7D4F', family: 'green' },
  { value: 'sage', label: 'Sage', hex: '#A3B49A', family: 'green' },
  { value: 'emerald', label: 'Emerald', hex: '#0F7A5A', family: 'green' },
  { value: 'burgundy', label: 'Burgundy', hex: '#6D1F33', family: 'red' },
  { value: 'red', label: 'Red', hex: '#C0312F', family: 'red' },
  { value: 'coral', label: 'Coral', hex: '#F07B67', family: 'orange' },
  { value: 'pink', label: 'Pink', hex: '#EE9DBA', family: 'pink' },
  { value: 'blush', label: 'Blush', hex: '#F3CFCB', family: 'pink' },
  { value: 'yellow', label: 'Yellow', hex: '#F4D35E', family: 'yellow' },
  { value: 'mustard', label: 'Mustard', hex: '#D1A52B', family: 'yellow' },
  { value: 'orange', label: 'Orange', hex: '#EE8A3C', family: 'orange' },
  { value: 'rust', label: 'Rust', hex: '#A84B26', family: 'orange' },
  { value: 'lavender', label: 'Lavender', hex: '#C3B1E1', family: 'purple' },
  { value: 'purple', label: 'Purple', hex: '#6E4A9E', family: 'purple' },
  { value: 'plum', label: 'Plum', hex: '#5E2F4F', family: 'purple' },
  { value: 'gold', label: 'Gold', hex: '#C9A54C', family: 'metallic' },
  { value: 'silver', label: 'Silver', hex: '#C3C6CC', family: 'metallic' },
  { value: 'metallic', label: 'Metallic', hex: '#B9B4A5', family: 'metallic' },
  { value: 'multicolor', label: 'Multicolour', hex: '#FFFFFF', family: null },
];

const BY_VALUE = new Map(WARDROBE_SHADES.map(shade => [shade.value, shade]));

export function wardrobeShade(value: string | null | undefined): WardrobeShade | undefined {
  return value ? BY_VALUE.get(value.trim().toLowerCase()) : undefined;
}

/** Light shades need a dark check mark and a thin outline to stay visible. */
export function isLightShade(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 186;
}
