import type { SearchResult } from '../../../../services/search/GoogleSearchService';
import { serpAPISearchService } from '../../../../services/search/SerpAPISearchService';
import { searchShoppingPriority } from '../guidedShoppingSearch';

jest.mock('../../../../services/search/SerpAPISearchService', () => ({
  serpAPISearchService: { search: jest.fn() },
}));

it('uses Canadian shopping listings and drops results with invalid links, prices or categories', async () => {
  const listing: SearchResult = {
    id: 'dress-pants', title: "Women's Pleated Dress Pants", brand: 'Retailer',
    url: 'https://www.google.com/search?ibp=oshop&prds=catalogid%3A123&q=dress+pants&gl=ca',
    image: 'https://example.com/pants.jpg', price: '$49.95', priceNumeric: 49.95,
    provider: 'serpapi',
  };
  jest.mocked(serpAPISearchService.search).mockResolvedValue({
    query: '', totalResults: 6, hasMore: false, currentStartIndex: 1,
    results: [
      listing,
      { ...listing, id: 'us', currency: undefined, price: 'US$49.95' },
      { ...listing, id: 'wrong-price', price: '£49.95' },
      { ...listing, id: 'wrong-link', url: 'https://www.google.com/search?q=pants' },
      { ...listing, id: 'wrong-item', title: 'Pleated Midi Skirt and Top Set' },
      { ...listing, id: 'wrong-provider', provider: 'hasdata' },
    ],
  });
  const { signal } = new AbortController();
  const results = await searchShoppingPriority({
    id: 'p', title: 'Tailored trousers', query: 'tailored trousers', category: 'bottoms', reason: '', wardrobeIds: [],
  }, 'female', 'ca', signal);
  expect(serpAPISearchService.search).toHaveBeenCalledWith("women's tailored trousers", 1, 24, {
    surface: 'guided-shopping', market: 'ca', signal,
  });
  expect(results.map(item => [item.id, item.currency, item.price])).toEqual([
    ['dress-pants', 'CAD', '49.95'], ['us', 'USD', '49.95'],
  ]);
});
