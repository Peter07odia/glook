const mockInvoke = jest.fn();
jest.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));

import { applyShoppingDetails, canLookUpShoppingDetails, openColorOption, shoppingProductDetailsService } from '../shoppingProductDetailsService';
import type { SearchResult } from '../search/GoogleSearchService';
import type { ShoppingProductDetails } from '../../../supabase/functions/_shared/shoppingProductDetails';

const card = (overrides: Partial<SearchResult> = {}): SearchResult => ({
  id: 'web-1', title: "Nike Women's Air Force 1 '07", brand: 'Journeys', price: '$119.99', image: 'https://img/card.webp',
  url: 'https://www.google.com/search?ibp=oshop&q=af1', source: 'google_shopping', provider: 'hasdata',
  immersiveProductPageToken: 'token-aaaaaaaaaaaaaaaaaaaa', ...overrides,
});
const offer = (store: string, total: number, link: string) => ({
  store, title: '', link, price: `$${total}`, priceNumeric: total, total: `$${total.toFixed(2)}`, totalNumeric: total,
  shipping: 'Free', rating: null, reviews: null, details: [],
});
const details: ShoppingProductDetails = {
  productId: '1775877576444125703', title: "Nike Women's Air Force 1 '07", brand: 'Nike',
  photos: ['https://img/card.webp', 'https://img/2.jpg'], description: 'Classic court style.', rating: 4.8, reviews: 3070, priceRange: '$94-$125',
  offers: [offer('Journeys', 119.99, 'https://www.journeys.com/p/af1'), offer('Nike', 93.75, 'https://www.nike.com/t/af1')],
};

beforeEach(() => mockInvoke.mockReset());

describe('shopping product details on a web card', () => {
  it('looks up only HasData shopping cards that carry a token', () => {
    expect(canLookUpShoppingDetails(card())).toBe(true);
    expect(canLookUpShoppingDetails(card({ provider: 'serpapi' }))).toBe(false);
    expect(canLookUpShoppingDetails(card({ provider: undefined }))).toBe(false);
    expect(canLookUpShoppingDetails(card({ immersiveProductPageToken: undefined }))).toBe(false);
    expect(canLookUpShoppingDetails(card({ source: 'google_images' }))).toBe(false);
  });

  it('points Shop at the lowest-total store and adds photos, brand and description', () => {
    const enriched = applyShoppingDetails(card(), details);
    expect(enriched).toMatchObject({
      id: 'web-1', url: 'https://www.nike.com/t/af1', price: '$93.75', merchant: 'Nike', brand: 'Nike',
      description: 'Classic court style.', enriched: true,
    });
    expect(enriched.enrichedData?.images).toEqual(['https://img/card.webp', 'https://img/2.jpg']);
    expect(enriched.enrichedData?.offers).toHaveLength(2);
  });

  it('keeps the card link when the lookup found no stores', () => {
    const enriched = applyShoppingDetails(card(), { ...details, offers: [] });
    expect(enriched.url).toBe('https://www.google.com/search?ibp=oshop&q=af1');
    expect(enriched.enrichedData?.images).toHaveLength(2);
  });

  it('sends only the token, and asks once per product', async () => {
    mockInvoke.mockResolvedValue({ data: { status: 'ok', details }, error: null });
    const item = card({ immersiveProductPageToken: 'token-once-bbbbbbbbbbbbbbb' });
    const [a, b] = await Promise.all([shoppingProductDetailsService.fetch(item), shoppingProductDetailsService.fetch(item)]);
    expect(a).toEqual({ status: 'ok', details });
    expect(b).toBe(a);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('shopping-product-details', { body: { token: 'token-once-bbbbbbbbbbbbbbb' } });
  });

  it('reports expired and limited lookups and retries them on the next open', async () => {
    const item = card({ immersiveProductPageToken: 'token-retry-ccccccccccccccc' });
    mockInvoke.mockResolvedValueOnce({ data: { status: 'expired' }, error: null });
    expect(await shoppingProductDetailsService.fetch(item)).toEqual({ status: 'expired' });
    mockInvoke.mockResolvedValueOnce({ data: { status: 'limit' }, error: null });
    expect(await shoppingProductDetailsService.fetch(item)).toEqual({ status: 'limit' });
    mockInvoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await shoppingProductDetailsService.fetch(item)).toEqual({ status: 'unavailable' });
    expect(mockInvoke).toHaveBeenCalledTimes(3);
  });

  it('skips SerpAPI cards without calling the server', async () => {
    expect(await shoppingProductDetailsService.fetch(card({ provider: 'serpapi' }))).toEqual({ status: 'skipped' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('opens another colour with its own photos and keeps the full colour list', async () => {
    const colorOptions = [{ name: 'Black/Black', token: 'tok-black-aaaaaaaaaaaaaaaa' }, { name: 'College Grey', token: 'tok-grey-aaaaaaaaaaaaaaaaa' }];
    const parent = applyShoppingDetails(card(), { ...details, colors: colorOptions });
    expect(parent.enrichedData?.colorOptions).toEqual(colorOptions);
    mockInvoke.mockResolvedValueOnce({ data: { status: 'ok', details: { ...details, photos: ['https://img/grey-1.jpg', 'https://img/grey-2.jpg'] } }, error: null });
    const grey = await openColorOption(parent, colorOptions[1]);
    expect(mockInvoke).toHaveBeenCalledWith('shopping-product-details', { body: { token: 'tok-grey-aaaaaaaaaaaaaaaaa' } });
    if (typeof grey === 'string') throw new Error(grey);
    expect(grey).toMatchObject({ id: 'web-1~color~College Grey', image: 'https://img/grey-1.jpg', url: 'https://www.nike.com/t/af1' });
    expect(grey.enrichedData).toMatchObject({ images: ['https://img/grey-1.jpg', 'https://img/grey-2.jpg'], colorOptions, selectedColor: 'College Grey' });
    mockInvoke.mockResolvedValueOnce({ data: { status: 'expired' }, error: null });
    expect(await openColorOption(grey, { name: 'Black/Black', token: 'tok-black-bbbbbbbbbbbbbbb' })).toBe('expired');
  });
});
