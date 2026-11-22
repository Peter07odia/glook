import { supabase } from '../../../lib/supabase';
import { fashionDraftsService } from '../fashionDrafts';

jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = jest.mocked(supabase.rpc);

describe('fashionDraftsService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('isEditor is true only when the rpc returns true', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null } as never);
    await expect(fashionDraftsService.isEditor()).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('is_fashion_editor');
    rpc.mockResolvedValueOnce({ data: null, error: null } as never);
    await expect(fashionDraftsService.isEditor()).resolves.toBe(false);
  });

  it('isEditor returns false when the rpc errors or throws', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'function does not exist' } } as never);
    await expect(fashionDraftsService.isEditor()).resolves.toBe(false);
    rpc.mockRejectedValueOnce(new Error('offline'));
    await expect(fashionDraftsService.isEditor()).resolves.toBe(false);
  });

  it('listDrafts returns rows and throws on error', async () => {
    rpc.mockResolvedValueOnce({ data: [{ slug: 'a' }], error: null } as never);
    await expect(fashionDraftsService.listDrafts()).resolves.toEqual([{ slug: 'a' }]);
    expect(rpc).toHaveBeenCalledWith('list_fashion_drafts');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'nope' } } as never);
    await expect(fashionDraftsService.listDrafts()).rejects.toThrow('nope');
  });

  it('publish calls publish_fashion_article with p_slug', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null } as never);
    await fashionDraftsService.publish('fear-of-god');
    expect(rpc).toHaveBeenCalledWith('publish_fashion_article', { p_slug: 'fear-of-god' });
  });

  it('discard calls discard_fashion_article and throws on error', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Draft not found' } } as never);
    await expect(fashionDraftsService.discard('gone')).rejects.toThrow('Draft not found');
    expect(rpc).toHaveBeenCalledWith('discard_fashion_article', { p_slug: 'gone' });
  });
});
