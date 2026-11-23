import { copyHasDataImages, hasDataImagePath, isHasDataFileUrl, type ImageCopyDeps } from './hasDataImages';

const HD = 'https://files.hasdata.com/YelvNRoPcga9mRiX3OC084JJpIP2/a1eb7519-151a-421e-901e-9abc12345678';
const webp = { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/webp' };

function deps(overrides: Partial<ImageCopyDeps> = {}) {
  const uploads: string[] = [];
  const d: ImageCopyDeps = {
    download: async () => webp,
    upload: async (path) => { uploads.push(path); return `https://cdn.example/search-images/${path}`; },
    ...overrides,
  };
  return { d, uploads };
}

describe('HasData image copying', () => {
  it('recognises only https files.hasdata.com URLs', () => {
    expect(isHasDataFileUrl(HD)).toBe(true);
    expect(isHasDataFileUrl('http://files.hasdata.com/x/y')).toBe(false);
    expect(isHasDataFileUrl('https://encrypted-tbn0.gstatic.com/shopping?q=1')).toBe(false);
    expect(isHasDataFileUrl('https://files.hasdata.com.evil.com/x')).toBe(false);
    expect(isHasDataFileUrl(undefined)).toBe(false);
  });

  it('builds a stable path from the file id and the real content type', () => {
    expect(hasDataImagePath(HD, 'image/webp')).toBe('hasdata/a1eb7519-151a-421e-901e-9abc12345678.webp');
    expect(hasDataImagePath(HD, 'image/jpeg; charset=binary')).toBe('hasdata/a1eb7519-151a-421e-901e-9abc12345678.jpg');
    expect(hasDataImagePath(HD, 'text/html')).toBeNull();
    expect(hasDataImagePath('https://files.hasdata.com/abc', 'image/webp')).toBeNull();
  });

  it('swaps HasData pictures for public copies and leaves other images alone', async () => {
    const { d, uploads } = deps();
    const items = [{ id: 'a', image: HD }, { id: 'b', image: 'https://encrypted-tbn0.gstatic.com/x' }];
    const result = await copyHasDataImages(items, d);
    expect(result.items).toEqual([
      { id: 'a', image: 'https://cdn.example/search-images/hasdata/a1eb7519-151a-421e-901e-9abc12345678.webp' },
      { id: 'b', image: 'https://encrypted-tbn0.gstatic.com/x' },
    ]);
    expect(uploads).toHaveLength(1);
    expect(result).toMatchObject({ copied: 1, dropped: 0 });
  });

  it('drops a result whose picture cannot be copied, keeping order', async () => {
    const other = HD.replace('a1eb7519', 'b2fc8620');
    const { d } = deps({ download: async (url) => (url === HD ? null : webp) });
    const result = await copyHasDataImages([{ id: 'fail', image: HD }, { id: 'ok', image: other }], d);
    expect(result.items.map((i) => i.id)).toEqual(['ok']);
    expect(result).toMatchObject({ copied: 1, dropped: 1 });
  });

  it('drops non-images, oversized files and failed uploads without throwing', async () => {
    const ids = ['c1d2e3f4a5', 'd2e3f4a5b6', 'e3f4a5b6c7', 'f4a5b6c7d8'].map((id) => `https://files.hasdata.com/u/${id}`);
    const { d } = deps({
      download: async (url) => {
        if (url.endsWith('c1d2e3f4a5')) return { bytes: new Uint8Array([1]), contentType: 'text/html' };
        if (url.endsWith('d2e3f4a5b6')) return { bytes: new Uint8Array(2_000_001), contentType: 'image/webp' };
        if (url.endsWith('e3f4a5b6c7')) throw new Error('network');
        return webp;
      },
      upload: async () => null,
    });
    const result = await copyHasDataImages(ids.map((image, i) => ({ i, image })), d);
    expect(result.items).toEqual([]);
    expect(result).toMatchObject({ copied: 0, dropped: 4 });
  });

  it('never runs more downloads at once than the concurrency limit', async () => {
    let active = 0, peak = 0;
    const { d } = deps({
      download: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return webp; },
    });
    const items = Array.from({ length: 30 }, (_, i) => ({ image: `https://files.hasdata.com/u/${String(i).padStart(10, 'a')}` }));
    const result = await copyHasDataImages(items, d, 7);
    expect(peak).toBeLessThanOrEqual(7);
    expect(result.copied).toBe(30);
  });
});
