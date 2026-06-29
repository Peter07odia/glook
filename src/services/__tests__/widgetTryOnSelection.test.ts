import { selectWidgetTryOnItems } from '../widgetTryOnSelection';

describe('widget try-on selection', () => {
  it('includes owned and accepted core garments but excludes accessories and unaccepted suggestions', () => {
    const result = selectWidgetTryOnItems({
      name: 'Complete look',
      createdAt: 1,
      items: [
        { id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops' },
        { id: 'bottom', name: 'Trousers', source: 'wardrobe', wardrobeItemId: 'bottom', category: 'bottoms' },
        { id: 'shoe', name: 'Slingbacks', source: 'suggestion', acceptedSuggestion: true, category: 'footwear' },
        { id: 'bag', name: 'Tote', source: 'wardrobe', wardrobeItemId: 'bag', category: 'accessories' },
        { id: 'coat', name: 'Coat suggestion', source: 'suggestion', acceptedSuggestion: false, category: 'outerwear' },
      ],
    } as any);

    expect(result.canGenerate).toBe(true);
    expect(result.items.map(item => item.id)).toEqual(['top', 'bottom', 'shoe']);
  });

  it('allows a dress and footwear as a complete core outfit', () => {
    const result = selectWidgetTryOnItems({
      name: 'Dress look',
      createdAt: 1,
      items: [
        { id: 'dress', name: 'Dress', source: 'wardrobe', wardrobeItemId: 'dress', category: 'dresses' },
        { id: 'shoe', name: 'Shoe', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear' },
      ],
    } as any);

    expect(result.canGenerate).toBe(true);
  });

  it('blocks generation when a required core slot is missing', () => {
    const result = selectWidgetTryOnItems({
      name: 'Incomplete look',
      createdAt: 1,
      items: [{ id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops' }],
    } as any);

    expect(result.canGenerate).toBe(false);
    expect(result.missingSlots).toEqual(['bottoms', 'shoes']);
  });
});
