import { combineLensResults, fetchLensMatches, parseLensResponse } from './lensProvider';
import { finderDiscoveryUrl, finderRetailerUrl } from './finderRetailerPolicy';

it('reads exact results from the exact_matches field and keeps them before visual lookalikes', () => {
  const exact = parseLensResponse({ exact_matches: [{ title: 'H&M source', link: 'https://www2.hm.com/en_us/productpage.123.html' }] }, 'exact_matches')!;
  const visual = parseLensResponse({ visual_matches: [{ title: 'Gap alternative', link: 'https://www.gap.com/browse/product.do?pid=1', exact_matches: true }] }, 'visual_matches')!;
  expect(combineLensResults(exact, visual).map(p => p.finderMatchType)).toEqual(['exact_image', 'visual']);
  expect(combineLensResults(exact, visual)[0].title).toBe('H&M source');
});
it('deduplicates an exact source also returned visually without downgrading its provenance', () => {
  expect(combineLensResults([{ link: 'https://hm.com/p/1', finderMatchType: 'exact_image' }], [{ link: 'https://hm.com/p/1', finderMatchType: 'visual', price: { value: 'EUR 10' } }]))
    .toEqual([{ link: 'https://hm.com/p/1', finderMatchType: 'exact_image', price: { value: 'EUR 10' } }]);
});
it('distinguishes genuine no-results from a failed provider account', () => {
  expect(parseLensResponse({ error: "Google Lens hasn't returned any results for this query." }, 'exact_matches')).toEqual([]);
  expect(parseLensResponse({ error: 'Your account has run out of searches.' }, 'visual_matches')).toBeNull();
});
it('tries another key on an HTTP-200 quota error, using only supported search types', async () => {
  const fetcher = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ error: 'Your account has run out of searches.' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ exact_matches: [{ title: 'Dress', link: 'https://hm.com/p/1' }] }) });
  const result = await fetchLensMatches(['first-test-key', 'second-test-key'], 'https://photos.test/dress.jpg', 'exact_matches', fetcher);
  expect(result.status).toBe('ok'); expect(result.matches).toHaveLength(1); expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(([url]) => new URL(url).searchParams.get('type') === 'exact_matches')).toBe(true);
});
it('does not spend another account key on a legitimate empty search', async () => {
  const fetcher = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ error: 'No search results found.' }) });
  expect(await fetchLensMatches(['a','b'], 'https://photos.test/photo.jpg', 'visual_matches', fetcher)).toEqual({ status: 'ok', matches: [] });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('admits real H&M product domains while still rejecting lookalikes and collection URLs', () => {
  for (const locale of ['en_us','en_ca','en_gb']) expect(finderRetailerUrl(`https://www2.hm.com/${locale}/productpage.123.html`)).not.toBeNull();
  expect(finderRetailerUrl('https://www2.hm.com.evil.com/en_us/productpage.123.html')).toBeNull();
  expect(finderDiscoveryUrl('https://www2.hm.com/en_us/women/shop-by-product/dresses.html')).toBeNull();
  expect(finderDiscoveryUrl('https://hm.com/search?q=dress')).toBeNull();
});
it('allows discovery without permitting an unknown store to be scraped by the server', () => {
  const url = 'https://a-new-retailer.com/products/unique-dress';
  expect(finderDiscoveryUrl(url)).not.toBeNull(); expect(finderRetailerUrl(url)).toBeNull();
});
