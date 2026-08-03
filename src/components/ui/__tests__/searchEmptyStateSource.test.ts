import fs from 'fs';
import path from 'path';

describe('Search empty state discovery experience', () => {
  const emptyStateSource = fs.readFileSync(
    path.join(__dirname, '..', 'EmptyStates.tsx'),
    'utf8',
  );
  const searchScreenSource = fs.readFileSync(
    path.join(__dirname, '..', '..', 'screens', 'SearchScreen.tsx'),
    'utf8',
  );

  it('promotes photo search with a visible Glook Finder entry point', () => {
    expect(emptyStateSource).toContain('Search by photo');
    expect(emptyStateSource).toContain('onPhotoSearch');
    expect(searchScreenSource).toContain('onPhotoSearch={handleImageSearchPress}');
    expect(searchScreenSource).toContain('searchActionLabel}>Photo');
  });

  it('uses discovery categories and removes the popular brands rail', () => {
    expect(emptyStateSource).toContain('Explore');
    expect(emptyStateSource).toContain('Summer dresses');
    expect(emptyStateSource).toContain('Everyday sneakers');
    expect(emptyStateSource).not.toContain('Popular Brands');
    expect(emptyStateSource).not.toContain('popularBrands');
    expect(emptyStateSource).not.toContain('discoveryGrid');
    expect(emptyStateSource).not.toContain('backgroundColor: search.backgroundColor');
  });

  it('shows recent searches only after the search field is focused', () => {
    const emptyStateStart = emptyStateSource.indexOf('function SearchEmptyState');
    const historyDropdownStart = emptyStateSource.indexOf('function SearchHistoryDropdown');
    const emptyStateSection = emptyStateSource.slice(emptyStateStart, historyDropdownStart);

    expect(emptyStateSection).not.toContain('Recent searches');
    expect(searchScreenSource).toContain('shouldShowRecentSearches(');
    expect(searchScreenSource).toContain('<SearchHistoryDropdown');
    expect(emptyStateSource).toContain('Recent searches');
    expect(emptyStateSource).toContain("position: 'absolute'");
    expect(searchScreenSource).toContain('safeAreaInsets.top + SEARCH_HEADER_HEIGHT');
    expect(searchScreenSource).toContain('top={searchHistoryTop}');
    expect(searchScreenSource).toContain('searchHistoryDismissLayer');
    expect(searchScreenSource).toContain('setIsSearchInputFocused(false)');

    const dropdownEnd = emptyStateSource.indexOf('function NoResultsEmptyState');
    const dropdownSection = emptyStateSource.slice(historyDropdownStart, dropdownEnd);
    expect(dropdownSection).not.toContain('<Search size=');
    expect(dropdownSection).not.toContain('<ChevronRight');
  });
});
