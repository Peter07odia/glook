import fs from 'fs';
import path from 'path';

describe('OutfitEditModal matching UX', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'OutfitEditModal.tsx'),
    'utf8',
  );

  it('labels results by stable outfit slot instead of the selected product title', () => {
    expect(source).toContain('Recommended {categoryDisplay} for this look');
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
    expect(source).toContain('searchForItemIndex(index, hasSearchedWeb)');
    expect(source).toContain('Only strong matches are shown.');
  });

  it('opens Swap without automatically firing a web search or reusing old web choices', () => {
    const handler = source.slice(
      source.indexOf('const handleFindItem'),
      source.indexOf('const handleSelectSearchResult'),
    );
    expect(handler).toContain('delete next[index]');
    expect(handler).not.toContain('await searchForItemIndex');
    expect(source).toContain("{hasSearchedWeb ? 'Refresh' : 'Search web'}");
  });
});
