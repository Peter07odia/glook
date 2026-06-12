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

  it('reports missing slots', () => {
    const result = validateOutfit([item('Black tee'), item('Denim jacket')]);
    expect(result.missingSlots).toEqual(['bottoms', 'shoes']);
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
