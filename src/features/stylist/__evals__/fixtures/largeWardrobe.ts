/**
 * Synthetic 150-item wardrobe for planner timing: 35 tops, 30 bottoms,
 * 15 dresses, 25 shoes, 20 outer layers and 25 bags with full model style
 * fields. Generated, not real data.
 */
import type { SavedWardrobeItem } from '../../../../services/searchItemToWardrobeService';

export function bigWardrobe(): SavedWardrobeItem[] {
  const colors = ['black', 'white', 'grey', 'beige', 'brown', 'navy', 'red', 'green', 'blue', 'pink'];
  const textures = ['cotton', 'knit', 'denim', 'leather', 'suede', 'silk_satin', 'wool_tailored'];
  const silhouettes = ['fitted', 'regular', 'relaxed', 'oversized'];
  const metals = ['gold', 'silver', 'none'];
  const out: SavedWardrobeItem[] = [];
  const add = (category: string, n: number, name: string, extra: Record<string, unknown> = {}) => {
    for (let i = 0; i < n; i += 1) {
      const id = `big-${category}-${i}`;
      const color = colors[i % colors.length];
      out.push({
        id,
        membership_id: `m-${id}`,
        is_favorite: false,
        name: `${color} ${name} ${i}`,
        image_url: `https://example.test/${id}.jpg`,
        source_type: 'user_upload',
        category_type: category,
        gender_target: 'female',
        style_attributes: {
          categorization: {
            stylist: {
              formality: 2 + (i % 3),
              warmth: 2 + (i % 3),
              colorFamily: color === 'navy' ? 'blue' : color,
              colorValue: 'mid',
              isNeutral: ['black', 'white', 'grey', 'beige', 'brown', 'navy'].includes(color),
              patternScale: i % 7 === 0 ? 'bold' : 'solid',
              statement: i % 7 === 0,
              coverage: 'medium',
              activity: 'everyday',
              effectiveGender: 'female',
              silhouette: silhouettes[i % silhouettes.length],
              length: i % 5 === 0 ? 'long' : 'regular',
              texture: textures[i % textures.length],
              visualWeight: ['light', 'medium', 'heavy'][i % 3],
              metal: metals[i % metals.length],
              confidence: 1,
              ...extra,
            },
          },
        },
      } as unknown as SavedWardrobeItem);
    }
  };
  add('tops', 35, 'top');
  add('bottoms', 30, 'trousers');
  add('dresses', 15, 'dress');
  add('footwear', 25, 'shoes');
  add('outerwear', 20, 'coat', { warmth: 4, role: 'layer' });
  add('accessories', 25, 'bag');
  return out;
}

