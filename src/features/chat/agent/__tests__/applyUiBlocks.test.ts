import { applyUiBlocks } from '../applyUiBlocks';
import { describeUiBlock } from '../modelContext';
import type { UiBlock } from '../types';
import type { ChatMessage } from '../../types';
import type { PlannedOutfit } from '../../../planner/types';
import type { SearchResult } from '../../../../services/search/GoogleSearchService';

const base: ChatMessage = { id: 'a1', text: 'Here you go.', isUser: false, timestamp: new Date(0) };

const OUTFIT: PlannedOutfit = {
  name: 'Polished',
  createdAt: 0,
  rationale: 'Crisp.',
  items: [
    { id: 'ff-004', name: 'White Silk Blouse', source: 'wardrobe', wardrobeItemId: 'ff-004', category: 'tops' },
    { id: 'ff-014', name: 'Black Tailored Trousers', source: 'wardrobe', wardrobeItemId: 'ff-014', category: 'bottoms' },
    { id: 'ff-031', name: 'Black Pointed Pumps', source: 'wardrobe', wardrobeItemId: 'ff-031', category: 'footwear' },
  ],
};
const RESULTS: SearchResult[] = [{ id: 'p1', title: 'Loafer', brand: 'Brand', url: 'https://shop.test/1', price: '$90' }];

const outfitBlock: UiBlock = { kind: 'outfit', outfit: OUTFIT, followUps: ['Swap the shoes', 'Make it warmer'] };
const productsBlock: UiBlock = { kind: 'products', query: 'black loafers', results: RESULTS, followUps: ['Cheaper'] };
const choiceBlock: UiBlock = { kind: 'choice', question: 'What vibe?', options: ['Polished', 'Relaxed'] };

describe('applyUiBlocks', () => {
  it('outfit maps to validated outfitData and follow-ups to quickPrompts', () => {
    const message = applyUiBlocks(base, [outfitBlock]);
    expect(message.outfitData).toMatchObject({ name: 'Polished', items: OUTFIT.items, rationale: 'Crisp.' });
    expect(message.outfitData?.missingSlots).toBeUndefined();
    expect(message.quickPrompts).toEqual(['Swap the shoes', 'Make it warmer']);
    expect(message.modelContext).toBe(describeUiBlock(outfitBlock));
    expect(message.text).toBe('Here you go.');
    expect(base.outfitData).toBeUndefined();
  });

  it('an incomplete outfit is flagged by validateOutfit', () => {
    const outfit = { ...OUTFIT, items: OUTFIT.items.slice(0, 1) };
    const message = applyUiBlocks(base, [{ kind: 'outfit', outfit }]);
    expect(message.outfitData?.missingSlots).toEqual(['bottoms', 'shoes']);
  });

  it('products map to searchResults, currentSearchTerm and a visual grid', () => {
    const message = applyUiBlocks(base, [productsBlock]);
    expect(message.searchResults).toEqual(RESULTS);
    expect(message.currentSearchTerm).toBe('black loafers');
    expect(message.resultPresentation).toBe('visual_grid');
    expect(message.quickPrompts).toEqual(['Cheaper']);
  });

  it('choice maps to quickPrompts and wins over follow-ups', () => {
    expect(applyUiBlocks(base, [choiceBlock]).quickPrompts).toEqual(['Polished', 'Relaxed']);
    expect(applyUiBlocks(base, [outfitBlock, choiceBlock]).quickPrompts).toEqual(['Polished', 'Relaxed']);
  });

  it('joins modelContext for multiple blocks with a newline', () => {
    const message = applyUiBlocks(base, [outfitBlock, productsBlock]);
    expect(message.modelContext).toBe(`${describeUiBlock(outfitBlock)}\n${describeUiBlock(productsBlock)}`);
  });

  it('keeps only the last block of each kind', () => {
    const second: UiBlock = { kind: 'outfit', outfit: { ...OUTFIT, name: 'Second look' } };
    const message = applyUiBlocks(base, [outfitBlock, productsBlock, second]);
    expect(message.outfitData?.name).toBe('Second look');
    expect(message.modelContext).toBe(`${describeUiBlock(productsBlock)}\n${describeUiBlock(second)}`);
    expect(message.modelContext).not.toContain('"Polished"');
  });

  it('no blocks leaves the message unchanged', () => {
    expect(applyUiBlocks(base, [])).toEqual(base);
  });
});
