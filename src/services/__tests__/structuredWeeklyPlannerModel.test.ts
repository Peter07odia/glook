import {
  applyWeeklyRepetitionPolicy,
  buildWardrobePlanningCatalog,
  validateStructuredDaySelection,
} from '../structuredWeeklyPlannerModel';

const goldenWardrobe = require('./fixtures/weeklyWardrobe.json');

const wardrobe = [
  { id: 'top-1', name: 'Silk shell', image_url: 'top.jpg', source_type: 'user_upload', category_type: 'tops' },
  { id: 'bottom-1', name: 'Editor trouser', image_url: 'bottom.jpg', source_type: 'user_upload', category_type: 'bottoms' },
  { id: 'shoe-1', name: 'H&M Ladies Pointed Slingbacks', image_url: 'shoe.jpg', source_type: 'search', category_type: 'footwear' },
  { id: 'dress-1', name: 'Column dress', image_url: 'dress.jpg', source_type: 'search', category_type: 'dresses' },
  {
    id: 'set-1',
    name: 'Knit top and trouser matching set',
    image_url: 'set.jpg',
    source_type: 'search',
    category_type: 'outfit_set',
    style_attributes: { extraction: { kind: 'set' } },
  },
] as any;

describe('structured weekly planner model', () => {
  it('keeps exact wardrobe IDs and authoritative vision categories', () => {
    const catalog = buildWardrobePlanningCatalog(wardrobe);
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Monday Look',
      itemRefs: [
        { wardrobeItemId: 'top-1', category: 'tops' },
        { wardrobeItemId: 'bottom-1', category: 'bottoms' },
        { wardrobeItemId: 'shoe-1', category: 'footwear' },
      ],
    }, catalog);

    expect(result.rejected).toEqual([]);
    expect(result.outfit.items.map(item => item.wardrobeItemId)).toEqual(['top-1', 'bottom-1', 'shoe-1']);
    expect(result.outfit.missingSlots).toEqual([]);
  });

  it('rejects a known wardrobe ID when Gemini assigns the wrong category', () => {
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Wrong category',
      itemRefs: [{ wardrobeItemId: 'dress-1', category: 'bottoms' }],
    }, buildWardrobePlanningCatalog(wardrobe));

    expect(result.outfit.items).toEqual([]);
    expect(result.rejected).toEqual([{ wardrobeItemId: 'dress-1', reason: 'category_mismatch' }]);
  });

  it('rejects unknown IDs instead of fuzzy matching them', () => {
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Unknown item',
      itemRefs: [{ wardrobeItemId: 'shoe-nearly-matches', category: 'footwear' }],
    }, buildWardrobePlanningCatalog(wardrobe));

    expect(result.outfit.items).toEqual([]);
    expect(result.rejected[0].reason).toBe('unknown_id');
  });

  it('plans a genuine outfit set as the complete top-and-bottom core', () => {
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Coordinated set',
      itemRefs: [
        { wardrobeItemId: 'set-1', category: 'outfit_set' },
        { wardrobeItemId: 'shoe-1', category: 'footwear' },
      ],
    }, buildWardrobePlanningCatalog(wardrobe));

    expect(result.rejected).toEqual([]);
    expect(result.outfit.items.map(item => item.category)).toEqual(['outfit_set', 'footwear']);
    expect(result.outfit.missingSlots).toEqual([]);
  });

  it('rejects a separate top when an outfit set already fills the core', () => {
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Overfilled set',
      itemRefs: [
        { wardrobeItemId: 'set-1', category: 'outfit_set' },
        { wardrobeItemId: 'top-1', category: 'tops' },
      ],
    }, buildWardrobePlanningCatalog(wardrobe));

    expect(result.rejected).toContainEqual({
      wardrobeItemId: 'top-1',
      reason: 'conflicting_core_slot',
    });
  });

  it('removes a third repeated core garment and exposes the resulting gap', () => {
    const catalog = buildWardrobePlanningCatalog(wardrobe);
    const days = ['2026-06-29', '2026-06-30', '2026-07-01'].map(date =>
      validateStructuredDaySelection({
        date,
        name: date,
        itemRefs: [
          { wardrobeItemId: 'top-1', category: 'tops' as const },
          { wardrobeItemId: 'bottom-1', category: 'bottoms' as const },
          { wardrobeItemId: 'shoe-1', category: 'footwear' as const },
        ],
      }, catalog).draft
    );

    const result = applyWeeklyRepetitionPolicy(days);
    expect(result[2].outfit.items.some(item => item.wardrobeItemId === 'top-1')).toBe(false);
    expect(result[2].outfit.missingSlots).toContain('top');
    expect(result[2].outfit.items.some(item => item.wardrobeItemId === 'shoe-1')).toBe(true);
  });

  it('has zero ID or category mismatches for the anonymized golden wardrobe', () => {
    const catalog = buildWardrobePlanningCatalog(goldenWardrobe);
    const result = validateStructuredDaySelection({
      date: '2026-06-29',
      name: 'Golden corporate look',
      itemRefs: [
        { wardrobeItemId: 'fixture-top-1', category: 'tops' },
        { wardrobeItemId: 'fixture-bottom-1', category: 'bottoms' },
        { wardrobeItemId: 'fixture-shoe-1', category: 'footwear' },
        { wardrobeItemId: 'fixture-coat-1', category: 'outerwear' },
      ],
    }, catalog);

    expect(result.rejected).toEqual([]);
    expect(result.outfit.items.every(item => item.wardrobeItemId && item.category)).toBe(true);
  });
});
