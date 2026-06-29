import { normalizePlannedOutfit } from '../plannerSnapshot';

describe('planner snapshot normalization', () => {
  it('adds inferred categories only to legacy records that lack vision-backed categories', () => {
    const normalized = normalizePlannedOutfit({
      name: 'Legacy look',
      createdAt: 1,
      items: [
        { id: 'shoe', name: 'Leather loafers', source: 'wardrobe', wardrobeItemId: 'shoe' },
        { id: 'known', name: 'Ambiguous editor piece', source: 'wardrobe', wardrobeItemId: 'known', category: 'bottoms' },
      ],
    } as any);

    expect(normalized.items[0].category).toBe('footwear');
    expect(normalized.items[1].category).toBe('bottoms');
  });

  it('does not mark legacy shopping suggestions as accepted', () => {
    const normalized = normalizePlannedOutfit({
      name: 'Legacy suggestion',
      createdAt: 1,
      items: [{ id: 'x', name: 'Suggested bag', source: 'suggestion' }],
    } as any);

    expect(normalized.items[0].acceptedSuggestion).toBe(false);
  });
});
