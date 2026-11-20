import AsyncStorage from '@react-native-async-storage/async-storage';
import { activeMainTab, initialStateForTab, loadLastTab, saveLastTab } from '../lastTab';

const stateOn = (tab: string, index = 2) => ({
  routes: [
    {
      name: 'Main',
      state: {
        index,
        routes: ['Discover', 'Search', tab, 'Wardrobe', 'Profile'].map(name => ({ name })),
      },
    },
  ],
});

describe('lastTab', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('reads the focused main tab', () => {
    expect(activeMainTab(stateOn('TryOn') as any)).toBe('TryOn');
    expect(activeMainTab(stateOn('Wardrobe', 3) as any)).toBe('Wardrobe');
  });

  it('ignores states without a Main tab navigator or with unknown tabs', () => {
    expect(activeMainTab(undefined)).toBeNull();
    expect(activeMainTab({ routes: [{ name: 'SearchScreen' }] } as any)).toBeNull();
    expect(activeMainTab(stateOn('Legacy') as any)).toBeNull();
  });

  it('saves the tab and restores it without any params', async () => {
    await saveLastTab(stateOn('Profile', 4) as any);
    const tab = await loadLastTab();
    expect(tab).toBe('Profile');
    expect(initialStateForTab(tab!)).toEqual({
      routes: [{ name: 'Main', state: { routes: [{ name: 'Profile' }] } }],
    });
  });

  it('rejects a stored value that is not a current tab', async () => {
    await AsyncStorage.setItem('navigation.lastMainTab.v1', 'Planner');
    expect(await loadLastTab()).toBeNull();
  });
});
