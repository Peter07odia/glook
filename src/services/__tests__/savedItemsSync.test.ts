jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/**
 * A tiny stand-in for the liked_items table: rows per user, plus a switch to
 * make the next writes fail like a dropped connection.
 */
type Row = { user_id: string; item_id: string; item: Record<string, unknown>; liked_at: string };
const mockDb = {
  rows: [] as Row[],
  session: null as null | { user: { id: string } },
  failWrites: false,
  failReads: false,
  calls: [] as string[],
};

jest.mock('../../lib/supabase', () => {
  const table = () => {
    const filters: Array<[string, unknown]> = [];
    const chain: any = {
      upsert: async (rows: Row[], opts: { ignoreDuplicates?: boolean }) => {
        mockDb.calls.push('upsert');
        if (mockDb.failWrites) return { error: { message: 'Network request failed' } };
        for (const row of rows) {
          const at = mockDb.rows.findIndex(r => r.user_id === row.user_id && r.item_id === row.item_id);
          if (at === -1) mockDb.rows.push({ ...row, liked_at: row.liked_at ?? new Date().toISOString() });
          else if (!opts?.ignoreDuplicates) mockDb.rows[at] = { ...mockDb.rows[at], ...row };
        }
        return { error: null };
      },
      delete: () => {
        mockDb.calls.push('delete');
        const del: any = {
          eq: (col: string, val: unknown) => { filters.push([col, val]); return del; },
          then: (resolve: (v: unknown) => void) => {
            if (mockDb.failWrites) return resolve({ error: { message: 'Network request failed' } });
            mockDb.rows = mockDb.rows.filter(r => !filters.every(([c, v]) => (r as any)[c] === v));
            resolve({ error: null });
          },
        };
        return del;
      },
      select: () => {
        mockDb.calls.push('select');
        const sel: any = {
          order: () => sel,
          limit: async () => {
            if (mockDb.failReads) return { data: null, error: { message: 'offline' } };
            const uid = mockDb.session?.user.id;
            const data = mockDb.rows
              .filter(r => r.user_id === uid)
              .sort((a, b) => b.liked_at.localeCompare(a.liked_at));
            return { data, error: null };
          },
        };
        return sel;
      },
    };
    return chain;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: mockDb.session } }) },
      from: () => table(),
    },
  };
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import { SavedItemsService, type SavedItem } from '../savedItemsService';

const item = (id: string, extra: Partial<SavedItem> = {}): SavedItem => ({
  id,
  title: `Item ${id}`,
  url: `https://www.fashionnova.com/products/${id}`,
  image: `https://img.test/${id}.jpg`,
  catalog: { retailer: 'fashionnova' } as SavedItem['catalog'],
  savedAt: '2026-11-16T10:00:00.000Z',
  ...extra,
});

const signIn = (id: string) => { mockDb.session = { user: { id } }; };

beforeEach(async () => {
  await AsyncStorage.clear();
  mockDb.rows = [];
  mockDb.session = null;
  mockDb.failWrites = false;
  mockDb.failReads = false;
  mockDb.calls = [];
});

describe('savedItemsService sync', () => {
  it('signed out: keeps likes on the device only', async () => {
    const service = new SavedItemsService();
    await service.saveItem(item('a'));
    expect((await service.getSavedItems()).map(i => i.id)).toEqual(['a']);
    expect(mockDb.calls).toEqual([]);
  });

  it('a like is stored on the account, and another device on the same account sees it', async () => {
    signIn('user-1');
    await new SavedItemsService().saveItem(item('a'));
    expect(mockDb.rows).toEqual([expect.objectContaining({ user_id: 'user-1', item_id: 'a' })]);

    await AsyncStorage.clear(); // the second device has nothing locally
    const phone = new SavedItemsService();
    const items = await phone.getSavedItems();
    expect(items.map(i => i.id)).toEqual(['a']);
    expect(items[0].url).toBe('https://www.fashionnova.com/products/a');
    expect(items[0].catalog?.retailer).toBe('fashionnova');
    expect(await phone.isItemSaved('a')).toBe(true);
  });

  it('unliking removes it from the account', async () => {
    signIn('user-1');
    const service = new SavedItemsService();
    await service.saveItem(item('a'));
    await service.unsaveItem('a');
    expect(mockDb.rows).toEqual([]);
    expect(await service.getSavedItems()).toEqual([]);
  });

  it('uploads likes saved on the device before the update, once, to the account that signs in', async () => {
    await AsyncStorage.setItem('colorsoflife_saved_items', JSON.stringify([item('old-1'), item('old-2')]));
    signIn('user-1');
    const service = new SavedItemsService();
    expect((await service.getSavedItems()).map(i => i.id).sort()).toEqual(['old-1', 'old-2']);
    expect(mockDb.rows.map(r => r.item_id).sort()).toEqual(['old-1', 'old-2']);
    expect(await AsyncStorage.getItem('colorsoflife_saved_items')).toBeNull();

    // A different account signing in on the same device does not inherit them.
    signIn('user-2');
    expect(await new SavedItemsService().getSavedItems()).toEqual([]);
  });

  it('keeps the old device likes if the upload fails, and retries next time', async () => {
    await AsyncStorage.setItem('colorsoflife_saved_items', JSON.stringify([item('old-1')]));
    signIn('user-1');
    mockDb.failWrites = true;
    const service = new SavedItemsService();
    await service.getSavedItems();
    expect(await AsyncStorage.getItem('colorsoflife_saved_items')).not.toBeNull();

    mockDb.failWrites = false;
    expect((await service.getSavedItems()).map(i => i.id)).toEqual(['old-1']);
    expect(mockDb.rows.map(r => r.item_id)).toEqual(['old-1']);
  });

  it('a like made offline is shown at once and reaches the account when back online', async () => {
    signIn('user-1');
    const service = new SavedItemsService();
    mockDb.failWrites = true;
    mockDb.failReads = true;
    expect(await service.saveItem(item('a'))).toBe(true);
    expect((await service.getSavedItems()).map(i => i.id)).toEqual(['a']);
    expect(mockDb.rows).toEqual([]);

    mockDb.failWrites = false;
    mockDb.failReads = false;
    expect((await service.getSavedItems()).map(i => i.id)).toEqual(['a']);
    expect(mockDb.rows.map(r => r.item_id)).toEqual(['a']);
  });

  it('an unlike made offline is not undone by the server copy', async () => {
    signIn('user-1');
    const service = new SavedItemsService();
    await service.saveItem(item('a'));
    mockDb.failWrites = true;
    await service.unsaveItem('a');
    expect(await service.getSavedItems()).toEqual([]);
    mockDb.failWrites = false;
    expect(await service.getSavedItems()).toEqual([]);
    expect(mockDb.rows).toEqual([]);
  });

  it('does not show one account\'s likes to another on the same device', async () => {
    signIn('user-1');
    const service = new SavedItemsService();
    await service.saveItem(item('a'));
    signIn('user-2');
    expect(await service.isItemSaved('a')).toBe(false);
    expect(await service.getSavedItems()).toEqual([]);
  });

  it('stores a compact snapshot, not the whole enrichment payload', async () => {
    signIn('user-1');
    const big = 'x'.repeat(10000);
    await new SavedItemsService().saveItem(item('a', {
      description: big,
      enrichedData: { images: Array.from({ length: 30 }, (_, i) => `https://img.test/${i}.jpg`), rawHtml: big } as any,
    }));
    const stored = mockDb.rows[0].item as any;
    expect(stored.description.length).toBeLessThanOrEqual(2000);
    expect(stored.enrichedData).toEqual({ images: expect.any(Array) });
    expect(stored.enrichedData.images.length).toBeLessThanOrEqual(8);
    expect(JSON.stringify(stored).length).toBeLessThan(8000);
  });
});
