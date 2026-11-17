import React from 'react';
import { usePhotoSearchEntry } from '../usePhotoSearchEntry';
const { act, create } = require('react-test-renderer');
const pending: Array<{ callback: () => void; cancel: jest.Mock }> = [];
jest.mock('react-native', () => ({ InteractionManager: { runAfterInteractions: (callback: () => void) => { const task = { callback, cancel: jest.fn() }; pending.push(task); return task; } } }));
const open = jest.fn(), consume = jest.fn();
function Harness({ id }: { id?: number }) { usePhotoSearchEntry(id, open, consume); return null; }
beforeEach(() => { pending.length = 0; jest.clearAllMocks(); });
it('waits for navigation, opens once per tap and does not repeat on rerenders or clearing the route', async () => {
  let root: any;
  await act(async () => { root = create(React.createElement(Harness, { id: 1 })); });
  expect(open).not.toHaveBeenCalled();
  await act(async () => { pending[0].callback(); });
  expect(open).toHaveBeenCalledTimes(1); expect(consume).toHaveBeenCalledTimes(1);
  await act(async () => { root.update(React.createElement(Harness, { id: undefined })); });
  await act(async () => { root.update(React.createElement(Harness, { id: 1 })); });
  expect(pending).toHaveLength(1);
  await act(async () => { root.update(React.createElement(Harness, { id: 2 })); });
  await act(async () => { pending[1].callback(); });
  expect(open).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
});
it('does not open a delayed chooser after leaving the screen', async () => {
  let root: any;
  await act(async () => { root = create(React.createElement(Harness, { id: 3 })); });
  await act(async () => root.unmount());
  pending[0].callback();
  expect(pending[0].cancel).toHaveBeenCalled(); expect(open).not.toHaveBeenCalled();
});
