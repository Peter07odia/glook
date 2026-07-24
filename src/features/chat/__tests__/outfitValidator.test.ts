import { validateOutfit } from '../outfitValidator';
import { OutfitItem } from '../../planner/types';

const item = (name: string): OutfitItem => ({ id: name, name, source: 'suggestion' });

describe('validateOutfit', () => {
  it('passes a complete top+bottom+shoes outfit', () => {
    const result = validateOutfit([
      item('White Oxford Shirt'),
      item('Tan chinos'),
      item('Leather loafers'),
    ]);
    expect(result.missingSlots).toEqual([]);
    expect(result.clashWarning).toBeNull();
  });

  it('accepts a dress as a one-piece replacing top+bottom', () => {
    const result = validateOutfit([item('Emerald wrap dress'), item('Nude heels')]);
    expect(result.missingSlots).toEqual([]);
  });

  it('accepts compatible outerwear layered over a dress', () => {
    const result = validateOutfit([
      item('Emerald wrap dress'),
      item('Cream tailored blazer'),
      item('Nude heels'),
    ]);
    expect(result.missingSlots).toEqual([]);
    expect(result.duplicateSlots).toEqual([]);
  });

  it('accepts a matching set as one coordinated top-and-bottom look', () => {
    const result = validateOutfit([
      { ...item('Knit matching set'), category: 'outfit_set' },
      item('White sneakers'),
    ]);
    expect(result.missingSlots).toEqual([]);
    expect(result.duplicateSlots).toEqual([]);
  });

  it('flags separate core pieces added beside a matching set', () => {
    const result = validateOutfit([
      { ...item('Knit matching set'), category: 'outfit_set' },
      item('White tee'),
      item('White sneakers'),
    ]);
    expect(result.duplicateSlots).toContain('conflicting core pieces');
  });

  it('reports missing slots', () => {
    const result = validateOutfit([item('Black tee'), item('Denim jacket')]);
    expect(result.missingSlots).toEqual(['bottoms', 'shoes']);
  });

  it('trusts the stored vision category instead of guessing from the item name', () => {
    const result = validateOutfit([
      { ...item('Silk shell'), category: 'tops' } as OutfitItem,
      { ...item('Editor trouser'), category: 'bottoms' } as OutfitItem,
      { ...item('H&M Ladies Pointed Slingbacks'), category: 'footwear' } as OutfitItem,
    ]);

    expect(result.missingSlots).toEqual([]);
  });

  it('flags competing warm colors', () => {
    const result = validateOutfit([
      item('Red silk blouse'),
      item('Mustard wide-leg trousers'),
      item('White sneakers'),
    ]);
    expect(result.clashWarning).toMatch(/red.*mustard|mustard.*red/i);
  });

  it('does not mistake color substrings inside other words', () => {
    // "tailored" contains "red" — must not count as a color
    const result = validateOutfit([
      item('Tailored mustard blazer'),
      item('Cream trousers'),
      item('White sneakers'),
    ]);
    expect(result.clashWarning).toBeNull();
  });
});

describe('duplicate slots', () => {
  it('flags two bottoms', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue baggy jeans'),
      item('Black skinny jeans'),
      item('White sneakers'),
    ]);
    expect(result.duplicateSlots).toEqual(['2 bottoms']);
  });

  it('flags two bags', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue jeans'),
      item('White sneakers'),
      item('Pink mini bag'),
      item('Chain handbag'),
    ]);
    expect(result.duplicateSlots).toEqual(['2 bags']);
  });

  it('does not flag a clean outfit', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue jeans'),
      item('White sneakers'),
      item('Pink mini bag'),
    ]);
    expect(result.duplicateSlots).toEqual([]);
  });

  it('allows a layering second top but flags a third', () => {
    const result = validateOutfit([
      item('White tank top'),
      item('Flannel shirt'),
      item('Striped tee'),
      item('Blue jeans'),
      item('White sneakers'),
    ]);
    expect(result.duplicateSlots).toEqual(['3 tops']);
  });
});
