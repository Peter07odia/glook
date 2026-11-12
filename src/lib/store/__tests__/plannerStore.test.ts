import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePlannerStore } from '../plannerStore';
import type { PlannedDay, PlannedOutfit } from '../../../features/planner/types';
import { plannedOutfitService } from '../../../services/plannedOutfitService';

jest.mock('../../../services/plannedOutfitService', () => ({
  plannedOutfitService: {
    fetchPlannedOutfits: jest.fn(async () => ({})),
    setWornStatus: jest.fn(async () => undefined),
  },
}));

const mockSetWornStatus = plannedOutfitService.setWornStatus as jest.Mock;
const mockFetchPlannedOutfits = plannedOutfitService.fetchPlannedOutfits as jest.Mock;

const outfit = (name: string): PlannedOutfit => ({
  name,
  createdAt: 1000,
  items: [
    {
      id: `${name}-item`,
      name: `${name} item`,
      source: 'wardrobe',
    },
  ],
});

const resetStore = () => {
  usePlannerStore.setState({
    activeUserId: null,
    isHydrating: false,
    isOpen: false,
    selectedDate: '2026-06-24',
    visibleMonth: '2026-06-01',
    days: {},
    summaries: {},
  });
};

describe('plannerStore user isolation', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetStore();
    mockFetchPlannedOutfits.mockReset();
    mockFetchPlannedOutfits.mockResolvedValue({});
  });

  it('stores planned outfits under the active user only', async () => {
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('User A Look'));

    expect(usePlannerStore.getState().days['2026-06-18']?.outfit?.name).toBe('User A Look');
    expect(await AsyncStorage.getItem('planner-storage:user-a')).toContain('User A Look');
    expect(await AsyncStorage.getItem('planner-storage')).toBeNull();

    await usePlannerStore.getState().setActiveUser('user-b');

    expect(usePlannerStore.getState().activeUserId).toBe('user-b');
    expect(usePlannerStore.getState().days).toEqual({});

    usePlannerStore.getState().setOutfitForDate('2026-06-19', outfit('User B Look'));
    expect(await AsyncStorage.getItem('planner-storage:user-b')).toContain('User B Look');

    await usePlannerStore.getState().setActiveUser('user-a');

    expect(usePlannerStore.getState().days['2026-06-18']?.outfit?.name).toBe('User A Look');
    expect(usePlannerStore.getState().days['2026-06-19']).toBeUndefined();
  });

  it('does not hydrate legacy shared planner storage into any user', async () => {
    await AsyncStorage.setItem(
      'planner-storage',
      JSON.stringify({
        state: {
          days: {
            '2026-06-18': { date: '2026-06-18', outfit: outfit('Legacy Look') },
          },
        },
        version: 0,
      })
    );

    await usePlannerStore.getState().setActiveUser('user-a');

    expect(usePlannerStore.getState().days).toEqual({});
    expect(await AsyncStorage.getItem('planner-storage')).toBeNull();
  });

  it('setOutfitForDate replaces the stored outfit, so a cleared wear answer does not survive', async () => {
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', { ...outfit('Worn Look'), wornStatus: 'worn' });
    expect(usePlannerStore.getState().days['2026-06-18']?.outfit?.wornStatus).toBe('worn');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('Edited Look'));
    const stored = usePlannerStore.getState().days['2026-06-18']?.outfit;
    expect(stored?.name).toBe('Edited Look');
    expect(stored?.wornStatus).toBeUndefined();
  });

  it('ignores save attempts before auth binds a user', async () => {
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('Anonymous Look'));

    expect(usePlannerStore.getState().days).toEqual({});
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('hydrates and normalizes version 2 user snapshots', async () => {
    await AsyncStorage.setItem(
      'planner-storage:user-a',
      JSON.stringify({
        version: 2,
        ownerUserId: 'user-a',
        days: {
          '2026-06-18': {
            date: '2026-06-18',
            outfit: {
              name: 'Legacy Look',
              createdAt: 1,
              items: [{ id: 'shoe', name: 'Pointed slingback shoes', source: 'wardrobe', wardrobeItemId: 'shoe' }],
            },
          },
        },
      })
    );

    await usePlannerStore.getState().setActiveUser('user-a');

    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.items[0].category).toBe('footwear');
  });
});

describe('plannerStore cloud hydration', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetStore();
    mockFetchPlannedOutfits.mockReset();
    mockFetchPlannedOutfits.mockResolvedValue({});
  });

  const cloudDay = (date: string, name: string): PlannedDay => ({
    date,
    outfit: outfit(name),
  });

  it('merges cloud planned days into an empty device on login', async () => {
    mockFetchPlannedOutfits.mockResolvedValue({
      '2026-07-01': cloudDay('2026-07-01', 'Cloud Look'),
    });

    await usePlannerStore.getState().setActiveUser('user-a');

    expect(mockFetchPlannedOutfits).toHaveBeenCalledWith('user-a');
    expect(usePlannerStore.getState().days['2026-07-01']?.outfit?.name).toBe('Cloud Look');
    expect(usePlannerStore.getState().summaries['2026-07-01']?.status).toBe('planned');
    // Merged result is cached locally for the next cold start.
    expect(await AsyncStorage.getItem('planner-storage:user-a')).toContain('Cloud Look');
  });

  it('lets the cloud win for a date present both locally and in the cloud', async () => {
    await AsyncStorage.setItem(
      'planner-storage:user-a',
      JSON.stringify({
        version: 3,
        ownerUserId: 'user-a',
        days: {
          '2026-07-01': cloudDay('2026-07-01', 'Stale Local Look'),
          '2026-07-02': cloudDay('2026-07-02', 'Local Only Look'),
        },
      })
    );
    mockFetchPlannedOutfits.mockResolvedValue({
      '2026-07-01': cloudDay('2026-07-01', 'Fresh Cloud Look'),
    });

    await usePlannerStore.getState().setActiveUser('user-a');

    const days = usePlannerStore.getState().days;
    // Cloud wins on the shared date.
    expect(days['2026-07-01']?.outfit?.name).toBe('Fresh Cloud Look');
    // Local-only date survives.
    expect(days['2026-07-02']?.outfit?.name).toBe('Local Only Look');
  });

  it('keeps local data when the cloud fetch fails', async () => {
    await AsyncStorage.setItem(
      'planner-storage:user-a',
      JSON.stringify({
        version: 3,
        ownerUserId: 'user-a',
        days: { '2026-07-01': cloudDay('2026-07-01', 'Offline Look') },
      })
    );
    mockFetchPlannedOutfits.mockResolvedValue({});

    await usePlannerStore.getState().setActiveUser('user-a');

    expect(usePlannerStore.getState().days['2026-07-01']?.outfit?.name).toBe('Offline Look');
  });

  it('refreshFromCloud merges newer cloud days into an open planner', async () => {
    await usePlannerStore.getState().setActiveUser('user-a');
    expect(usePlannerStore.getState().days).toEqual({});

    mockFetchPlannedOutfits.mockResolvedValue({
      '2026-07-03': cloudDay('2026-07-03', 'Later Cloud Look'),
    });

    await usePlannerStore.getState().refreshFromCloud();

    expect(usePlannerStore.getState().days['2026-07-03']?.outfit?.name).toBe('Later Cloud Look');
  });

  it('refreshFromCloud is a no-op when no user is bound', async () => {
    await usePlannerStore.getState().refreshFromCloud();
    expect(mockFetchPlannedOutfits).not.toHaveBeenCalled();
  });
});

describe('plannerStore.setWornStatus', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetStore();
    mockFetchPlannedOutfits.mockReset();
    mockFetchPlannedOutfits.mockResolvedValue({});
    mockSetWornStatus.mockReset();
    mockSetWornStatus.mockResolvedValue(undefined);
  });

  it('updates optimistically and calls the service with the active user', async () => {
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('Look'));

    usePlannerStore.getState().setWornStatus('2026-06-18', 'worn');

    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.wornStatus).toBe('worn');
    expect(mockSetWornStatus).toHaveBeenCalledWith({ userId: 'user-a', dateKey: '2026-06-18', status: 'worn' });
  });

  it('reverts and warns once when the service fails, without throwing', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockSetWornStatus.mockRejectedValue(new Error('nope'));
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('Look'));

    usePlannerStore.getState().setWornStatus('2026-06-18', 'skipped');
    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.wornStatus).toBe('skipped');
    await new Promise(resolve => setImmediate(resolve));

    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.wornStatus).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('does not touch a different user\'s days when a failing save resolves after an account switch', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    let rejectSave: (e: Error) => void = () => undefined;
    mockSetWornStatus.mockReturnValue(new Promise((_, reject) => { rejectSave = reject; }));
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('A Look'));
    usePlannerStore.getState().setWornStatus('2026-06-18', 'worn');

    await usePlannerStore.getState().setActiveUser('user-b');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', { ...outfit('B Look'), wornStatus: 'worn' });
    rejectSave(new Error('nope'));
    await new Promise(resolve => setImmediate(resolve));

    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.name).toBe('B Look');
    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.wornStatus).toBe('worn');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('does not overwrite a replaced outfit when the save fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    let rejectSave: (e: Error) => void = () => undefined;
    mockSetWornStatus.mockReturnValue(new Promise((_, reject) => { rejectSave = reject; }));
    await usePlannerStore.getState().setActiveUser('user-a');
    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('Old'));
    usePlannerStore.getState().setWornStatus('2026-06-18', 'skipped');

    usePlannerStore.getState().setOutfitForDate('2026-06-18', outfit('New'));
    rejectSave(new Error('nope'));
    await new Promise(resolve => setImmediate(resolve));

    expect(usePlannerStore.getState().days['2026-06-18'].outfit?.name).toBe('New');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('does nothing without an active user or outfit', async () => {
    usePlannerStore.getState().setWornStatus('2026-06-18', 'worn');
    expect(mockSetWornStatus).not.toHaveBeenCalled();
  });
});
