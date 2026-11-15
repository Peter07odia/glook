import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useNewArrivalsFeed } from '../useNewArrivalsFeed';
import { newArrivalsService, CatalogCountry } from '../../../services/newArrivalsService';

jest.mock('../../../services/newArrivalsService', () => ({ newArrivalsService: { getPage: jest.fn() } }));
const request = newArrivalsService.getPage as jest.Mock;
const pending = () => { let resolve!: (value: any) => void; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
let feed: ReturnType<typeof useNewArrivalsFeed>;
function Probe({country}: {country: CatalogCountry}) { feed = useNewArrivalsFeed(country, 'women'); return null; }
const item = (id: string) => ({ id, title: id });
const cursor = { snapshot: '20261114000000000', stream: 'US:women', page: 2, pages: 3 };

describe('New Arrivals pagination lifecycle', () => {
  let renderer: ReactTestRenderer;
  beforeEach(() => request.mockReset());
  afterEach(() => act(() => renderer?.unmount()));

  it('does not let an older country response replace the current country', async () => {
    const us = pending(), ca = pending();
    request.mockReturnValueOnce(us.promise).mockReturnValueOnce(ca.promise);
    await act(async () => { renderer = create(<Probe country="US" />); });
    await act(async () => { renderer.update(<Probe country="CA" />); });
    await act(async () => { ca.resolve({items:[item('canada')],nextCursor:null}); });
    await act(async () => { us.resolve({items:[item('america')],nextCursor:cursor}); });
    expect(feed.items.map(p => p.id)).toEqual(['canada']);
    expect(feed.hasMore).toBe(false);
    expect(feed.loading).toBe(false);
  });

  it('coalesces repeated scroll events, deduplicates products and retries the failed page', async () => {
    request.mockResolvedValueOnce({items:[item('one')],nextCursor:cursor});
    await act(async () => { renderer = create(<Probe country="US" />); });
    const page = pending(); request.mockReturnValueOnce(page.promise);
    await act(async () => { feed.loadMore(); feed.loadMore(); });
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => { page.resolve({items:[item('one'),item('two')],nextCursor:{...cursor,page:3}}); });
    expect(feed.items.map(p => p.id)).toEqual(['one','two']);
    request.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { feed.loadMore(); });
    expect(feed.error).toBeTruthy();
    expect(feed.items).toHaveLength(2);
    request.mockResolvedValueOnce({items:[item('three')],nextCursor:null});
    await act(async () => { feed.loadMore(); });
    expect(request.mock.calls[3][0].cursor.page).toBe(3);
    expect(feed.items.map(p => p.id)).toEqual(['one','two','three']);
    expect(feed.hasMore).toBe(false);
  });
});
