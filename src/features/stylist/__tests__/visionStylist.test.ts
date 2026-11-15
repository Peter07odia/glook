import { readFileSync } from 'fs';
import { join } from 'path';
import { buildCategorizationStylist, STYLIST_VISION_PROMPT_BLOCK, STYLIST_VISION_SCHEMA } from '../attributes/visionStylist';
import { FASHION_ITEM_PROMPT, FASHION_ITEM_RESPONSE_SCHEMA } from '../../../services/visionAnalysisService';

describe('buildCategorizationStylist', () => {
  test('returns the normalised stylist block', () => {
    expect(
      buildCategorizationStylist({ stylist: { formality: 4, warmth: 2, coverage: 'medium', confidence: 0.8 } } as never),
    ).toEqual({ formality: 4, warmth: 2, coverage: 'medium', confidence: 0.8, stylistVersion: 6 });
  });

  test('drops out-of-range values', () => {
    expect(buildCategorizationStylist({ stylist: { formality: 7, warmth: 3 } } as never)).toEqual({ warmth: 3, stylistVersion: 6 });
  });

  test('undefined when absent or empty', () => {
    expect(buildCategorizationStylist({} as never)).toBeUndefined();
    expect(buildCategorizationStylist({ stylist: { formality: 'high' } } as never)).toBeUndefined();
  });
});

describe('vision prompt and schema', () => {
  test('the schema asks for integer formality and warmth 1-5, optional', () => {
    const stylist = (FASHION_ITEM_RESPONSE_SCHEMA.properties as Record<string, any>).stylist;
    expect(stylist).toBe(STYLIST_VISION_SCHEMA);
    expect(stylist.properties.formality).toEqual({ type: 'integer', minimum: 1, maximum: 5 });
    expect(stylist.properties.warmth).toEqual({ type: 'integer', minimum: 1, maximum: 5 });
    expect(FASHION_ITEM_RESPONSE_SCHEMA.required).not.toContain('stylist');
  });

  test('the prompt includes the stylist block', () => {
    expect(FASHION_ITEM_PROMPT).toContain(STYLIST_VISION_PROMPT_BLOCK);
  });

  test('asks for formalityMax, the highest level the item can be styled up to', () => {
    expect(STYLIST_VISION_SCHEMA.properties).toHaveProperty('formalityMax', { type: 'integer', minimum: 1, maximum: 5 });
    expect(STYLIST_VISION_PROMPT_BLOCK).toContain(
      '"formalityMax": highest level this item can be styled up to; equal to formality if single-purpose',
    );
    expect(buildCategorizationStylist({ stylist: { formality: 2, formalityMax: 5 } } as never)).toEqual({
      formality: 2,
      formalityMax: 5,
      stylistVersion: 6,
    });
  });

  test.each([
    ['silhouette', ['fitted', 'regular', 'relaxed', 'oversized']],
    ['length', ['cropped', 'regular', 'long']],
    [
      'texture',
      ['knit', 'denim', 'leather', 'suede', 'silk_satin', 'cotton', 'wool_tailored', 'sheer_lace', 'technical', 'sequin_embellished', 'fur_shearling', 'other'],
    ],
    ['visualWeight', ['light', 'medium', 'heavy']],
    ['metal', ['gold', 'silver', 'mixed', 'none']],
    ['role', ['base', 'statement', 'layer']],
  ])('asks for %s with its exact values', (field, values) => {
    expect(STYLIST_VISION_SCHEMA.properties).toHaveProperty(field, { type: 'string', enum: values });
    expect(STYLIST_VISION_PROMPT_BLOCK).toContain(`"${field}": "${values.join('|')}"`);
  });

  test('stores the new style fields, validated', () => {
    expect(
      buildCategorizationStylist({ stylist: { texture: 'denim', silhouette: 'baggy', role: 'layer', metal: 'none' } } as never),
    ).toEqual({ texture: 'denim', role: 'layer', metal: 'none', stylistVersion: 6 });
  });

  test('categorization stores the stylist block', () => {
    const source = readFileSync(join(__dirname, '../../../services/itemCategorizationService.ts'), 'utf8');
    expect(source).toMatch(/stylist:\s*buildCategorizationStylist\(analysis\)/);
  });
});
