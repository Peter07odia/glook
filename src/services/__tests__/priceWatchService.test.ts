const mockInvoke = jest.fn();

jest.mock('../../lib/supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) }, from: jest.fn() },
}));

import { canWatchPrice, priceWatchService } from '../priceWatchService';

const catalogItem = {
  id: 'p1',
  title: 'Wool Coat',
  image: 'https://img.example/p1.jpg',
  url: 'https://www.gap.com/browse/product.do?pid=1',
  catalog: { retailer: 'gap' },
};

describe('canWatchPrice', () => {
  it('only offers the bell on curated catalog products with a retailer link', () => {
    expect(canWatchPrice(catalogItem)).toBe(true);
    expect(canWatchPrice({ ...catalogItem, catalog: undefined })).toBe(false);
    expect(canWatchPrice({ ...catalogItem, url: undefined })).toBe(false);
    expect(canWatchPrice({ ...catalogItem, url: 'http://www.gap.com/x' })).toBe(false);
    expect(canWatchPrice(null)).toBe(false);
  });
});

describe('priceWatchService.startWatch', () => {
  beforeEach(() => mockInvoke.mockReset());

  it('sends the product to the price-watch function and returns the server baseline', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true, watch: { id: 'w1', baseline_price: '129.00', baseline_currency: 'USD' } }, error: null });
    await expect(priceWatchService.startWatch(catalogItem)).resolves.toEqual({
      ok: true,
      watch: { id: 'w1', baselinePrice: 129, baselineCurrency: 'USD' },
    });
    expect(mockInvoke).toHaveBeenCalledWith('price-watch', {
      body: { url: catalogItem.url, productId: 'p1', title: 'Wool Coat', image: catalogItem.image, retailer: 'gap' },
    });
  });

  it('surfaces the server reason from a non-2xx response', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: { context: { status: 422, json: async () => ({ success: false, code: 'unsupported_store', error: 'Price tracking is not available for this store yet.' }) } },
    });
    await expect(priceWatchService.startWatch(catalogItem)).resolves.toEqual({
      ok: false,
      code: 'unsupported_store',
      message: 'Price tracking is not available for this store yet.',
    });
  });

  it('never calls the server for items without a catalog link', async () => {
    await expect(priceWatchService.startWatch({ title: 'Search result' })).resolves.toMatchObject({ ok: false, code: 'unsupported_store' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
