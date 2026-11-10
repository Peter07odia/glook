// Tells the flat-lay model WHICH garment to keep. Without it, a store photo of
// a model in a black top and jeans saved as "jeans" can come back as the top.

export interface GarmentTargetSource {
  name?: string | null;
  subCategory?: string | null;
  category?: string | null;
  label?: string | null;
}

export interface GarmentTarget {
  // Short noun used in the prompt, e.g. "flare jeans".
  noun: string;
  // Full sentence describing the item to keep.
  description: string;
}

const MAX_NOUN_LENGTH = 60;
const MAX_NAME_LENGTH = 100;

// Broad buckets are a last resort: "bottoms" still beats "garment".
const CATEGORY_NOUNS: Record<string, string> = {
  tops: 'top',
  bottoms: 'bottoms (pants, jeans, skirt, or shorts)',
  dresses: 'dress',
  dress: 'dress',
  outerwear: 'outerwear piece (jacket or coat)',
  footwear: 'shoes',
  shoes: 'shoes',
  accessories: 'accessory',
  swimwear: 'swimwear',
  activewear: 'activewear piece',
  loungewear: 'loungewear piece',
  undergarments: 'undergarment',
};

const clean = (value: unknown, maxLength: number): string => {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\r\n"`]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? text.slice(0, maxLength).trim() : text;
};

// Upload placeholders and filenames say nothing about the garment.
const isUninformativeName = (name: string): boolean => (
  !name
  || /^(fashion item|my fashion item|untitled item|garment|item)\b/i.test(name)
  || /^(img|image|photo|screenshot|wardrobe-import|pxl|dsc)[-_ ]?\d*/i.test(name)
  || /\.(jpe?g|png|heic|webp)$/i.test(name)
);

export function buildGarmentTarget(source: GarmentTargetSource): GarmentTarget | null {
  const subCategory = clean(source.subCategory, MAX_NOUN_LENGTH).toLowerCase();
  const category = clean(source.category, MAX_NOUN_LENGTH).toLowerCase();
  const label = clean(source.label, MAX_NOUN_LENGTH);
  const name = clean(source.name, MAX_NAME_LENGTH);
  const usefulName = isUninformativeName(name) ? '' : name;
  const usefulLabel = isUninformativeName(label) ? '' : label.toLowerCase();

  const noun = (subCategory && subCategory !== 'unknown' ? subCategory : '')
    || usefulLabel
    || CATEGORY_NOUNS[category]
    || '';
  if (!noun) return null;

  const description = usefulName && usefulName.toLowerCase() !== noun
    ? `the ${noun} listed as "${usefulName}"`
    : `the ${noun}`;
  return { noun, description };
}

export function buildGarmentTargetInstruction(target: GarmentTarget | null): string {
  if (!target) return '';
  return `- The item to keep is ${target.description}. Keep ONLY this ${target.noun}
- If the photo shows other clothing or accessories (for example a top worn with jeans, or shoes worn with a dress), remove them completely
- Never return a different garment than the ${target.noun}; if it is partly hidden, reconstruct only its hidden parts faithfully
`;
}
