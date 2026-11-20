import React from 'react';
import { act, create } from 'react-test-renderer';
import { clearFinderSession, useFinderPhotoSearch } from '../useFinderPhotoSearch';
const mockPrepare = jest.fn(), mockSearch = jest.fn(), mockDetect = jest.fn();
const mockEnrich = jest.fn(), mockPose = jest.fn();
jest.mock('../../../services/finderProductDetailsService', () => ({ finderProductDetailsService: { enrichBatch: (...args: unknown[]) => mockEnrich(...args) } }));
jest.mock('../../../services/reverseImageSearchService', () => ({ reverseImageSearchService: {
  prepareImage: (...args: unknown[]) => mockPrepare(...args), searchUploadedImage: (...args: unknown[]) => mockSearch(...args),
} }));
jest.mock('../../../services/hotspotService', () => ({ hotspotService: { getHotspotsForImage: (...args: unknown[]) => mockDetect(...args), describePose: (...args: unknown[]) => mockPose(...args) } }));
const top = { label: 'top', description: 'red vest', confidence: .9, kind: 'piece' as const, detectionVersion: 4, bbox: { x: .2, y: .2, w: .4, h: .3 } };
const pants = { ...top, label: 'pants', bbox: { x: .2, y: .5, w: .4, h: .4 } };
function deferred<T>() { let resolve!: (v: T) => void; let reject!: (e: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
let finder: ReturnType<typeof useFinderPhotoSearch>, root: ReturnType<typeof create>;
function Harness() { finder = useFinderPhotoSearch('u1'); return null; }
beforeEach(async () => {
  jest.clearAllMocks();
  clearFinderSession();
  mockEnrich.mockImplementation(async items => items);
  mockPrepare.mockImplementation(async (uri, _user, bbox) => ({ uploadedImageUrl: `${uri}${bbox ? '-crop' : ''}`, localUri: `${uri}${bbox ? '-crop' : ''}` }));
  mockDetect.mockResolvedValue([top, pants]); mockSearch.mockResolvedValue([]);
  await act(async () => { root = create(<Harness />); });
});
afterEach(async () => { await act(async () => root.unmount()); });
it('detects before whole-photo search resolves and uses the chosen crop; whole look is cached', async () => {
  const whole = deferred<any[]>(); mockSearch.mockReturnValueOnce(whole.promise);
  await act(async () => finder.start('photo'));
  expect(finder.detecting).toBe(false); expect(finder.hotspots).toHaveLength(2); expect(finder.searching).toBe(true);
  await act(async () => finder.select(top));
  expect(mockPrepare).toHaveBeenLastCalledWith('photo', 'u1', top.bbox, expect.any(AbortSignal));
  expect(finder.selected).toEqual(top); expect(finder.thumbnail).toBe('photo-crop');
  await act(async () => finder.select(null));
  await act(async () => whole.resolve([{ id: 'whole' }]));
  expect(finder.results[0].id).toBe('whole');
  await act(async () => finder.select(top));
  expect(mockSearch).toHaveBeenCalledTimes(2);
  expect(mockPrepare).toHaveBeenCalledTimes(2);
});
it('ignores slower item responses after another item is selected', async () => {
  await act(async () => finder.start('photo'));
  const slow = deferred<any[]>(); mockSearch.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([{ id: 'pants' }]);
  await act(async () => finder.select(top)); await act(async () => finder.select(pants));
  await act(async () => slow.resolve([{ id: 'top' }]));
  expect(finder.selected?.label).toBe('pants'); expect(finder.results[0].id).toBe('pants');
});
it('ignores a removed photo and aborts its search without closing a newer search', async () => {
  const old = deferred<any[]>(); mockSearch.mockReturnValueOnce(old.promise);
  await act(async () => finder.start('old'));
  const signal = mockSearch.mock.calls[0][1];
  await act(async () => { finder.reset(); finder.start('new'); });
  expect(signal.aborted).toBe(true);
  await act(async () => old.resolve([{ id: 'old' }]));
  expect(finder.imageUri).toBe('new'); expect(finder.results).toEqual([]); expect(finder.error).toBeNull();
});
it('keeps the selected item on failure and retries it without repeating whole-photo detection', async () => {
  await act(async () => finder.start('photo'));
  mockSearch.mockRejectedValueOnce(new Error('Daily limit reached.'));
  await act(async () => finder.select(top));
  expect(finder.error).toBe('Daily limit reached.'); expect(finder.imageUri).toBe('photo');
  mockSearch.mockResolvedValueOnce([{ id: 'retry' }]);
  await act(async () => finder.retry());
  expect(finder.results[0].id).toBe('retry'); expect(mockDetect).toHaveBeenCalledTimes(1);
});
it('manual selection searches its cropped image without cropping it twice', async () => {
  await act(async () => finder.start('photo'));
  await act(async () => finder.select({ ...top, label: 'item' }, 'manual-crop'));
  expect(mockPrepare).toHaveBeenLastCalledWith('manual-crop', 'u1', undefined, expect.any(AbortSignal));
  expect(finder.thumbnail).toBe('manual-crop');
});
it('shows Lens immediately, applies verified retailer details progressively, and restores them from the selection cache', async () => {
  const checked = deferred<any[]>();
  mockSearch.mockResolvedValueOnce([{ id: 'vest', title: 'Lens thumbnail' }]);
  mockEnrich.mockReturnValueOnce(checked.promise);
  await act(async () => finder.start('photo'));
  expect(finder.searching).toBe(false); expect(finder.results[0].title).toBe('Lens thumbnail');
  await act(async () => checked.resolve([{ id: 'vest', title: 'Retailer vest', price: 'GBP 125.00' }]));
  expect(finder.results[0].title).toBe('Retailer vest');
  await act(async () => finder.select(top));
  await act(async () => finder.select(null));
  expect(finder.results[0].price).toBe('GBP 125.00');
});
it('never applies old product enrichment to a new photo or a different selected garment', async () => {
  const checked = deferred<any[]>();
  mockSearch.mockResolvedValueOnce([{ id: 'vest' }]); mockEnrich.mockReturnValueOnce(checked.promise);
  await act(async () => finder.start('old'));
  await act(async () => finder.start('new'));
  await act(async () => checked.resolve([{ id: 'old-enrichment' }]));
  expect(finder.imageUri).toBe('new'); expect(finder.results).toEqual([]);
});
it('Try on this look reuses an item search the user already ran, and returns the crop as fallback', async () => {
  await act(async () => finder.start('photo'));
  mockSearch.mockResolvedValueOnce([{ id: 'vest', url: 'https://shop/v', image: 'v.jpg' }]);
  await act(async () => finder.select(top));
  const calls = mockSearch.mock.calls.length;
  let match: Awaited<ReturnType<typeof finder.matchFor>> | undefined;
  await act(async () => { match = await finder.matchFor(top); });
  expect(mockSearch).toHaveBeenCalledTimes(calls);
  expect(match?.results[0].id).toBe('vest');
  expect(match?.uploadedImageUrl).toBe('photo-crop');
});
it('a look search started first is reused by a later tap on the same piece', async () => {
  await act(async () => finder.start('photo'));
  mockSearch.mockResolvedValueOnce([{ id: 'pants-match' }]);
  await act(async () => { await finder.matchFor(pants); });
  const calls = mockSearch.mock.calls.length;
  await act(async () => finder.select(pants));
  expect(mockSearch).toHaveBeenCalledTimes(calls);
  expect(finder.results[0].id).toBe('pants-match');
});
it('drops store-rejected listings from a piece\'s matches', async () => {
  await act(async () => finder.start('photo'));
  mockSearch.mockResolvedValueOnce([{ id: 'social' }, { id: 'shop' }]);
  mockEnrich.mockImplementation(async items => items.map((item: any) => item.id === 'social' ? null : item));
  let match: Awaited<ReturnType<typeof finder.matchFor>> | undefined;
  await act(async () => { match = await finder.matchFor(top); });
  expect(match?.results.map(item => item.id)).toEqual(['shop']);
});

describe('leaving Finder and coming back', () => {
  const remount = async () => {
    await act(async () => root.unmount());
    await act(async () => { root = create(<Harness />); });
  };

  it('restores the photo, dots and selected results without paying for them again', async () => {
    mockSearch.mockResolvedValueOnce([{ id: 'whole' }]).mockResolvedValueOnce([{ id: 'vest' }]);
    await act(async () => finder.start('photo'));
    await act(async () => finder.select(top));
    expect(finder.results[0].id).toBe('vest');
    const searches = mockSearch.mock.calls.length, uploads = mockPrepare.mock.calls.length, detections = mockDetect.mock.calls.length;

    await remount();
    expect(finder.imageUri).toBe('photo');
    expect(finder.hotspots).toHaveLength(2);
    expect(finder.selected).toEqual(top);
    expect(finder.results[0].id).toBe('vest');
    expect(finder.searching).toBe(false);

    await act(async () => finder.select(null));
    expect(finder.results[0].id).toBe('whole');
    expect(mockSearch).toHaveBeenCalledTimes(searches);
    expect(mockPrepare).toHaveBeenCalledTimes(uploads);
    expect(mockDetect).toHaveBeenCalledTimes(detections);
  });

  it('re-runs only the search that was still in flight when the user left', async () => {
    const pending = new Promise<any[]>(() => {});
    mockSearch.mockResolvedValueOnce([{ id: 'whole' }]).mockReturnValueOnce(pending);
    await act(async () => finder.start('photo'));
    await act(async () => finder.select(pants));
    expect(finder.searching).toBe(true);

    mockSearch.mockResolvedValueOnce([{ id: 'pants' }]);
    await remount();
    expect(finder.selected?.label).toBe('pants');
    expect(finder.results[0].id).toBe('pants');
  });

  it('forgets the photo after Close, so the next visit starts clean', async () => {
    await act(async () => finder.start('photo'));
    await act(async () => finder.reset());
    await remount();
    expect(finder.imageUri).toBeNull();
  });

  it('never restores another account\'s photo', async () => {
    await act(async () => finder.start('photo'));
    await act(async () => root.unmount());
    let other: ReturnType<typeof useFinderPhotoSearch> | undefined;
    function OtherUser() { other = useFinderPhotoSearch('u2'); return null; }
    await act(async () => { root = create(<OtherUser />); });
    expect(other?.imageUri).toBeNull();
  });

  it('keeps the photo pose across visits and asks for it once', async () => {
    mockPose.mockResolvedValue('Standing full body, arms open wide at shoulder height, head level.');
    await act(async () => finder.start('photo'));
    let pose: string | null = null;
    await act(async () => { pose = await finder.poseFor(); });
    expect(pose).toMatch(/arms open wide/);
    expect(mockPose).toHaveBeenCalledWith('photo');
    await remount();
    await act(async () => { pose = await finder.poseFor(); });
    expect(pose).toMatch(/arms open wide/);
    expect(mockPose).toHaveBeenCalledTimes(1);
  });
});
