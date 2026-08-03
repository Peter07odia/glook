import { buildWidgetTryOnFingerprint, selectWidgetTryOnItems } from '../widgetTryOnSelection';

describe('widget try-on selection', () => {
  it('includes owned and accepted core garments but excludes accessories and unaccepted suggestions', () => {
    const result = selectWidgetTryOnItems({
      name: 'Complete look',
      createdAt: 1,
      items: [
        { id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops', image: 'top.png' },
        { id: 'bottom', name: 'Trousers', source: 'wardrobe', wardrobeItemId: 'bottom', category: 'bottoms', image: 'bottom.png' },
        { id: 'shoe', name: 'Slingbacks', source: 'suggestion', acceptedSuggestion: true, category: 'footwear', image: 'shoe.png' },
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
        { id: 'dress', name: 'Dress', source: 'wardrobe', wardrobeItemId: 'dress', category: 'dresses', image: 'dress.png' },
        { id: 'shoe', name: 'Shoe', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear', image: 'shoe.png' },
      ],
    } as any);

    expect(result.canGenerate).toBe(true);
  });

  it('allows a matching set and footwear as a complete core outfit', () => {
    const result = selectWidgetTryOnItems({
      name: 'Set look',
      createdAt: 1,
      items: [
        { id: 'set', name: 'Shirt and shorts set', source: 'wardrobe', wardrobeItemId: 'set', category: 'outfit_set', image: 'set.png' },
        { id: 'shoe', name: 'Wallabee shoes', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear', image: 'shoe.png' },
      ],
    } as any);

    expect(result.canGenerate).toBe(true);
    expect(result.items.map(item => item.id)).toEqual(['set', 'shoe']);
  });

  it('reports the exact planned item that has no try-on image', () => {
    const result = selectWidgetTryOnItems({
      name: 'Missing image',
      createdAt: 1,
      items: [
        { id: 'dress', name: 'Black dress', source: 'wardrobe', wardrobeItemId: 'dress', category: 'dresses', image: 'dress.png' },
        { id: 'shoe', name: 'Leather shoes', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear' },
      ],
    } as any);

    expect(result.canGenerate).toBe(false);
    expect(result.missingImageItems).toEqual(['Leather shoes']);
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

  it('does not change the try-on fingerprint when only accessories change', () => {
    const base = {
      name: 'Work look',
      createdAt: 1,
      items: [
        { id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops', image: 'top.png' },
        { id: 'bottom', name: 'Trousers', source: 'wardrobe', wardrobeItemId: 'bottom', category: 'bottoms', image: 'bottom.png' },
        { id: 'shoe', name: 'Shoe', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear', image: 'shoe.png' },
      ],
    } as any;

    const withBag = {
      ...base,
      items: [...base.items, { id: 'bag', name: 'Bag', source: 'wardrobe', wardrobeItemId: 'bag', category: 'accessories', image: 'bag.png' }],
    } as any;

    expect(buildWidgetTryOnFingerprint(withBag)).toBe(buildWidgetTryOnFingerprint(base));
  });

  it('changes the try-on fingerprint when a core item changes', () => {
    const outfit = {
      name: 'Work look',
      createdAt: 1,
      items: [
        { id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops', image: 'top.png' },
        { id: 'bottom', name: 'Trousers', source: 'wardrobe', wardrobeItemId: 'bottom', category: 'bottoms', image: 'bottom.png' },
        { id: 'shoe', name: 'Shoe', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear', image: 'shoe.png' },
      ],
    } as any;
    const changed = {
      ...outfit,
      items: outfit.items.map((item: any) => item.id === 'shoe'
        ? { ...item, id: 'shoe-2', wardrobeItemId: 'shoe-2', image: 'shoe-2.png' }
        : item),
    };

    expect(buildWidgetTryOnFingerprint(changed)).not.toBe(buildWidgetTryOnFingerprint(outfit));
  });
});
