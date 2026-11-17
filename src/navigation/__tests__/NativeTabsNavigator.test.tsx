import React from 'react';
import { Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { createNativeTabsNavigator } from '../NativeTabsNavigator';

jest.mock('react-native-screens', () => ({ BottomTabs: 'NativeTabs', BottomTabsScreen: 'NativeTabScreen' }));
jest.mock('@react-navigation/elements', () => ({ Screen: ({ children }: any) => children }));
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  return {
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaInsetsContext: React.createContext({ top: 62, bottom: 34, left: 0, right: 0 }),
    useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }),
  };
});

type Tabs = { Discover: undefined; Search: undefined; TryOn: { nonce?: number } | undefined; Wardrobe: undefined; Profile: undefined };
const Tab = createNativeTabsNavigator<Tabs>();
const navigation = createNavigationContainerRef<Tabs>();
const mounted = jest.fn();
function Chat() {
  const [draft, setDraft] = React.useState('');
  React.useEffect(() => { mounted(); }, []);
  return <TextInput testID="draft" value={draft} onChangeText={setDraft} />;
}
function Content() { return <Text testID="clearance">{useBottomTabBarHeight()}</Text>; }
const listener = jest.fn();
function App({ badge = 3 }: { badge?: number }) {
  return <NavigationContainer ref={navigation}>
    <Tab.Navigator screenListeners={{ tabPress: listener }}>
      <Tab.Screen name="Discover" component={Content} options={{ nativeIcon: { sfSymbolName: 'sparkles' } }} />
      <Tab.Screen name="Search" component={Chat} options={{ tabBarLabel: 'Chat', nativeIcon: { sfSymbolName: 'bubble.left' } }} />
      <Tab.Screen name="TryOn" component={Content} options={{ tabBarLabel: 'Try On', nativeIcon: { sfSymbolName: 'tshirt' } }} />
      <Tab.Screen name="Wardrobe" component={Content} />
      <Tab.Screen name="Profile" component={Content} options={{ tabBarBadge: badge || undefined }} />
    </Tab.Navigator>
  </NavigationContainer>;
}

describe('native tab bar navigation contract', () => {
  let tree: ReactTestRenderer;
  const tabs = () => tree.root.findAllByType('NativeTabScreen' as any);
  function select(name: keyof Tabs) {
    const key = navigation.getRootState().routes.find(route => route.name === name)!.key;
    act(() => tree.root.findByType('NativeTabs' as any).props.onNativeFocusChange({ nativeEvent: { tabKey: key } }));
  }
  beforeEach(() => { jest.clearAllMocks(); act(() => { tree = create(<App />); }); });
  afterEach(() => { act(() => tree.unmount()); });

  it('uses five native items with UIKit-owned selection and a native profile badge', () => {
    expect(tabs().map(tab => tab.props.title)).toEqual(['Discover', 'Chat', 'Try On', 'Wardrobe', 'Profile']);
    expect(tabs().filter(tab => tab.props.isFocused)).toHaveLength(1);
    expect(tabs()[4].props.badgeValue).toBe('3');
    act(() => tree.update(<App badge={0} />));
    expect(tabs()[4].props.badgeValue).toBeUndefined();
  });

  it('mounts content lazily and retains a chat draft across native tab changes', () => {
    expect(mounted).not.toHaveBeenCalled();
    select('Search');
    act(() => tree.root.findByProps({ testID: 'draft' }).props.onChangeText('My unsent styling request'));
    select('Wardrobe');
    select('Search');
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ testID: 'draft' }).props.value).toBe('My unsent styling request');
  });

  it('preserves programmatically supplied Try On parameters when returning through the native bar', () => {
    act(() => navigation.navigate('TryOn', { nonce: 123 }));
    select('Discover'); select('TryOn');
    expect(navigation.getCurrentRoute()).toMatchObject({ name: 'TryOn', params: { nonce: 123 } });
  });

  it('honors prevented tab presses and ignores unknown native keys', () => {
    listener.mockImplementationOnce(event => event.preventDefault());
    select('TryOn');
    expect(navigation.getCurrentRoute()?.name).toBe('Discover');
    act(() => tree.root.findByType('NativeTabs' as any).props.onNativeFocusChange({ nativeEvent: { tabKey: 'stale-key' } }));
    expect(navigation.getCurrentRoute()?.name).toBe('Discover');
  });

  it('emits repeated tab presses without replacing params or remounting content', () => {
    select('Search'); select('Search');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ testID: 'clearance' }).props.children).toBe(83);
  });
});
