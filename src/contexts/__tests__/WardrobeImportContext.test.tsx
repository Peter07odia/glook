import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { WardrobeImportQueue } from '../../features/wardrobe/wardrobeImportQueue';
import {
  WardrobeImportProvider,
  useWardrobeImport,
  type WardrobeImportContextValue,
} from '../WardrobeImportContext';

let mockCurrentUser: { id: string } | null = { id: 'user-1' };

jest.mock('../AuthContext', () => ({
  useAuth: () => ({ user: mockCurrentUser }),
}));

const photo = {
  uri: 'file://shirt.jpg',
  fileName: 'shirt.jpg',
  mimeType: 'image/jpeg',
  width: 900,
  height: 1200,
};

describe('WardrobeImportProvider', () => {
  let renderer: ReactTestRenderer | undefined;

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
    renderer = undefined;
    mockCurrentUser = { id: 'user-1' };
  });

  it('exposes queue actions and reactive import state', async () => {
    const queue = new WardrobeImportQueue(async () => ({ itemId: 'saved-item' }));
    let context: WardrobeImportContextValue | undefined;
    const Consumer = () => {
      context = useWardrobeImport();
      return null;
    };

    await act(async () => {
      renderer = create(
        <WardrobeImportProvider queue={queue}>
          <Consumer />
        </WardrobeImportProvider>,
      );
    });
    await act(async () => {
      context?.enqueue([photo], 'camera');
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(context).toMatchObject({
      activeCount: 0,
      persistenceRevision: 1,
    });
    expect(context?.entries[0]).toMatchObject({ status: 'completed', itemId: 'saved-item' });
    expect(typeof context?.retry).toBe('function');
    expect(typeof context?.dismiss).toBe('function');
    expect(typeof context?.dismissBatchSummary).toBe('function');
  });

  it('resets imports when the authenticated user changes or signs out', async () => {
    const queue = new WardrobeImportQueue(async () => new Promise(() => undefined));
    let context: WardrobeImportContextValue | undefined;
    const Consumer = () => {
      context = useWardrobeImport();
      return null;
    };
    const tree = () => (
      <WardrobeImportProvider queue={queue}>
        <Consumer />
      </WardrobeImportProvider>
    );

    await act(async () => {
      renderer = create(tree());
    });
    act(() => {
      context?.enqueue([photo], 'library');
    });
    expect(context?.entries).toHaveLength(1);

    mockCurrentUser = null;
    await act(async () => {
      renderer?.update(tree());
    });

    expect(context?.entries).toEqual([]);
    expect(context?.persistenceRevision).toBe(0);
  });
});
