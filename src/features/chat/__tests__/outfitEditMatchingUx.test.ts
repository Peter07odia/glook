import fs from 'fs';
import path from 'path';

describe('OutfitEditModal matching UX', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'OutfitEditModal.tsx'),
    'utf8',
  );

  it('labels results by stable outfit slot instead of the selected product title', () => {
    expect(source).toContain('Online picks');
    expect(source).not.toContain('Search results for "{item.name}"');
  });

  it('keeps the picker open after selecting a web result', () => {
    const handler = source.slice(
      source.indexOf('const handleSelectSearchResult'),
      source.indexOf('// Search the web for an item to fill a missing outfit slot'),
    );
    expect(handler).toContain('setExpandedIndex(itemIndex)');
    expect(handler).not.toContain('setExpandedIndex(null)');
  });

  it('always exposes wardrobe and web matching controls with refresh', () => {
    expect(source).toContain('From your wardrobe');
    expect(source).toContain("slotSearchResults === undefined ? 'Search web' : 'Refresh'");
    // The swap card: "Find similar online" runs the one search; "More" only reveals more of it.
    expect(source).toContain('onPress={() => searchForItemIndex(index)}');
    const moreTile = source.slice(source.indexOf('{/* "More" sits after the last pick'), source.indexOf("That's everything I found"));
    expect(moreTile).toContain('showMoreWebPicks(index)');
    expect(moreTile).not.toContain('searchForItemIndex');
    expect(source).toContain('Only strong matches are shown.');
  });

  it('opens Swap without automatically firing a web search or reusing old web choices', () => {
    const handler = source.slice(
      source.indexOf('const handleFindItem'),
      source.indexOf('const handleSelectSearchResult'),
    );
    expect(handler).toContain('delete next[index]');
    expect(handler).not.toContain('await searchForItemIndex');
    // The web search is a deliberate tap: shown as a row until the user asks for it.
    expect(source).toContain('Find similar online');
    expect(source).toContain('{!hasSearchedWeb && searchingIndex !== index ? (');
  });
});
