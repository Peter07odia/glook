import { formatRichSummary, isGenderAllowed } from '../wardrobeContextService';

const item = (overrides: Record<string, any>) => ({
  id: 'x',
  name: 'Black Crew Neck Tee',
  image_url: 'https://img/x.jpg',
  category_type: 'tops',
  gender_target: 'female',
  brand: null,
  style_attributes: { categorization: { colors: { primary: 'black' } } },
  ...overrides,
});

describe('formatRichSummary', () => {
  it('excludes items whose gender conflicts with allowed targets', () => {
    const items = [
      item({ name: 'Dior Mens Oblique Tee', gender_target: 'male' }),
      item({ name: 'SKIMS Rib Tank', gender_target: 'female' }),
      item({ name: 'Plain White Tee', gender_target: 'unisex' }),
      item({ name: 'Mystery Top', gender_target: 'unknown' }),
    ];
    const summary = formatRichSummary(items as any, { allowedGenders: ['female', 'unisex', 'unknown'] })!;
    expect(summary).not.toContain('Dior Mens Oblique Tee');
    expect(summary).toContain('SKIMS Rib Tank');
    expect(summary).toContain('Plain White Tee');
    expect(summary).toContain('Mystery Top');
  });

  it('keeps everything when no filter is provided', () => {
    const items = [item({ name: 'Dior Mens Oblique Tee', gender_target: 'male' })];
    expect(formatRichSummary(items as any, {})).toContain('Dior Mens Oblique Tee');
  });

  it('groups items under a category header with a count', () => {
    const items = [item({})];
    const summary = formatRichSummary(items as any, {})!;
    // CATEGORY_LABELS may decorate the label — assert the stable parts only
    expect(summary).toContain('(1)');
    expect(summary).toContain('Black Crew Neck Tee');
  });

  it('returns the empty-wardrobe message for no items', () => {
    expect(formatRichSummary([], {})).toBe('User has no wardrobe items saved yet.');
  });

  it('tags each rich item with a short id so the model can cite exact pieces', () => {
    const items = [item({ id: 'abc12345-6789-0000-1111-222233334444', name: 'Grey Blazer' })];
    const summary = formatRichSummary(items as any, {})!;
    expect(summary).toContain('Grey Blazer');
    expect(summary).toContain('#abc12345');
  });
});

describe('isGenderAllowed', () => {
  it('returns true when allowed is undefined', () => {
    expect(isGenderAllowed('male', undefined)).toBe(true);
    expect(isGenderAllowed(undefined, undefined)).toBe(true);
  });

  it('keeps unknown or missing gender regardless of allowed list', () => {
    expect(isGenderAllowed('unknown', ['female'])).toBe(true);
    expect(isGenderAllowed(undefined, ['female'])).toBe(true);
    expect(isGenderAllowed(null, ['female'])).toBe(true);
  });

  it('respects the allowed list', () => {
    const allowed = ['female', 'unisex', 'unknown'] as const;
    expect(isGenderAllowed('male', allowed as any)).toBe(false);
    expect(isGenderAllowed('female', allowed as any)).toBe(true);
    expect(isGenderAllowed('unisex', allowed as any)).toBe(true);
  });

  it('uses explicit title wording when an older item has no saved gender', () => {
    const allowed = ['female', 'unisex', 'unknown'] as const;
    expect(isGenderAllowed('unknown', allowed, "H&M Men's Hoodie and Joggers Set")).toBe(false);
    expect(isGenderAllowed(undefined, allowed, "Women's Linen Matching Set")).toBe(true);
    expect(isGenderAllowed('unknown', allowed, 'Minimal Knit Co-ord')).toBe(true);
  });

  it('falls back to the garment type when an untagged item has no gender words', () => {
    const forMen = ['male', 'unisex', 'unknown'] as const;
    expect(isGenderAllowed('unknown', forMen, 'Pleated Midi Skirt')).toBe(false);
    expect(isGenderAllowed(undefined, forMen, 'Black Block Heels')).toBe(false);
    expect(isGenderAllowed('unknown', forMen, 'Grey Crewneck Sweater')).toBe(true);
    expect(isGenderAllowed('unknown', forMen, 'Light Blue Dress Shirt')).toBe(true);
    const forWomen = ['female', 'unisex', 'unknown'] as const;
    expect(isGenderAllowed('unknown', forWomen, 'Navy Silk Tie')).toBe(false);
    expect(isGenderAllowed('unknown', forWomen, 'Pleated Midi Skirt')).toBe(true);
  });

  it('a stored target still beats the garment type', () => {
    expect(isGenderAllowed('unisex', ['male', 'unisex', 'unknown'], 'Pleated Midi Skirt')).toBe(true);
  });
});
