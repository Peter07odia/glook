import { MULTI_OCCASION_WARDROBE } from '../__evals__/fixtures/multiOccasionWardrobe';
import {
  LENGTHS,
  METALS,
  normalizeModelStylist,
  resolveStylistAttributes,
  SILHOUETTES,
  STYLE_ROLES,
  TEXTURES,
  VISUAL_WEIGHTS,
} from '../attributes/resolve';
import { deriveStylistAttributes } from '../attributes/heuristics';

const FIELDS = {
  silhouette: SILHOUETTES,
  length: LENGTHS,
  texture: TEXTURES,
  visualWeight: VISUAL_WEIGHTS,
  metal: METALS,
  role: STYLE_ROLES,
} as const;
type Field = keyof typeof FIELDS;

/** Fallback a heuristic gives when no word matches. */
const DEFAULTS: Record<Field, string> = {
  silhouette: 'regular',
  length: 'regular',
  texture: 'other',
  visualWeight: 'medium',
  metal: 'none',
  role: 'base',
};

type Coverage = Record<Field, { model: number; heuristic: number; default: number }>;

function coverage(): Coverage {
  const out = Object.fromEntries(
    (Object.keys(FIELDS) as Field[]).map(f => [f, { model: 0, heuristic: 0, default: 0 }]),
  ) as Coverage;
  for (const item of MULTI_OCCASION_WARDROBE) {
    const model = normalizeModelStylist(item.style_attributes?.categorization?.stylist);
    const heuristic = deriveStylistAttributes(item);
    for (const field of Object.keys(FIELDS) as Field[]) {
      if (model[field] !== undefined) out[field].model += 1;
      else if (heuristic[field] === DEFAULTS[field]) out[field].default += 1;
      else out[field].heuristic += 1;
    }
  }
  return out;
}

describe('style field coverage on the multi-occasion wardrobe', () => {
  test('resolution fills every style field with a valid value for every item', () => {
    for (const item of MULTI_OCCASION_WARDROBE) {
      const attrs = resolveStylistAttributes(item);
      for (const [field, values] of Object.entries(FIELDS)) {
        expect({ item: item.name, field, ok: (values as readonly string[]).includes(attrs[field as Field] as string) }).toEqual({
          item: item.name,
          field,
          ok: true,
        });
      }
    }
  });

  test('model style values win over the heuristic', () => {
    const byName = (name: string) => resolveStylistAttributes(MULTI_OCCASION_WARDROBE.find(i => i.name === name)!);
    // The heuristic reads "gabardine" as tailored wool; the model says cotton.
    expect(byName('Camel Trench Coat').texture).toBe('cotton');
    expect(byName('Black Leather Jacket')).toMatchObject({ silhouette: 'fitted', length: 'cropped', role: 'layer' });
    expect(byName('Gold Chain Clutch')).toMatchObject({ metal: 'gold', visualWeight: 'light', role: 'statement' });
  });

  test('coverage: model for tagged items, heuristic or default for the rest', () => {
    const c = coverage();
    console.log(
      `Style field coverage (${MULTI_OCCASION_WARDROBE.length} items):\n` +
        (Object.keys(c) as Field[]).map(f => `- ${f}: model ${c[f].model}, heuristic ${c[f].heuristic}, default ${c[f].default}`).join('\n'),
    );
    for (const field of Object.keys(c) as Field[]) {
      const { model, heuristic, default: fallback } = c[field];
      expect(model + heuristic + fallback).toBe(MULTI_OCCASION_WARDROBE.length);
    }
    // Garments carry all six model fields; shoes and bags only the four that apply.
    const tagged = MULTI_OCCASION_WARDROBE.filter(i => i.style_attributes?.categorization?.stylist);
    const taggedGarments = tagged.filter(i => i.category_type !== 'footwear' && i.category_type !== 'accessories');
    expect(tagged.length).toBeGreaterThan(0);
    expect(taggedGarments.length).toBeGreaterThan(0);
    for (const field of ['texture', 'visualWeight', 'metal', 'role'] as const) expect(c[field].model).toBe(tagged.length);
    for (const field of ['silhouette', 'length'] as const) expect(c[field].model).toBe(taggedGarments.length);
  });
});
