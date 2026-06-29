import { buildStyleSuggestionSearchQueries } from '../styleSuggestionSearch';

describe('buildStyleSuggestionSearchQueries', () => {
  it('searches product rows instead of metadata labels from advice cards', () => {
    expect(buildStyleSuggestionSearchQueries({
      title: 'This option provides a modern and elegant silhouette suitable for formal occasions',
      items: [
        'Item: Tailored Jumpsuit',
        'Color: Black, Deep Emerald Green, Sapphire Blue',
        'Material: Crepe, Satin',
        'Silhouette: Wide-leg',
        'Straight-leg',
        'Accessories: Pointed-toe heels, Statement earrings',
      ],
    })).toEqual([
      'Tailored Jumpsuit',
      'Pointed-toe heels',
      'Statement earrings',
    ]);
  });

  it('falls back to the title when a suggestion has only metadata', () => {
    expect(buildStyleSuggestionSearchQueries({
      title: 'Modern pantsuit option',
      items: [
        'Color: Emerald Green',
        'Material: Satin',
      ],
    })).toEqual(['Modern pantsuit option Emerald Green Satin']);
  });
});
