import React from 'react';
import { Animated, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FloatingGlassMenu, FloatingGlassTabBar } from '../FloatingGlassTabBar';
import { draggedTabHighlight, floatingTabClearance, tabHighlightPosition, tabIndexAt } from '../floatingTabGeometry';

let mockReduceMotion = false;
const mockGestures: Record<string, Function>[] = [];
const mockReportHeight = jest.fn();
jest.mock('../../components/ui/LiquidGlass', () => ({
  LiquidGlassSurface: 'GlassMaterial',
  useLiquidGlassPreferences: () => ({ reduceMotion: mockReduceMotion }),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  BottomTabBarHeightCallbackContext: require('react').createContext((...args: unknown[]) => mockReportHeight(...args)),
}));
jest.mock('@react-navigation/native', () => ({
  CommonActions: { navigate: (payload: unknown) => ({ type: 'NAVIGATE', payload }) },
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: any) => children,
  Gesture: { Pan: () => {
    const handlers: Record<string, Function> = {};
    mockGestures.push(handlers);
    const gesture: Record<string, Function> = {};
    for (const name of ['runOnJS', 'activeOffsetX', 'failOffsetY', 'maxPointers', 'cancelsTouchesInView']) gesture[name] = () => gesture;
    for (const name of ['onStart', 'onUpdate', 'onEnd', 'onFinalize']) gesture[name] = callback => { handlers[name] = callback; return gesture; };
    return gesture;
  } },
}));

const items = ['Discover', 'Chat', 'Try On', 'Wardrobe', 'Profile'].map(label => ({
  key: label, label, renderIcon: () => <Text>Icon</Text>,
}));

describe('floating tab touch geometry', () => {
  it('clamps a finger beyond either edge and maps the middle to Try On', () => {
    expect(tabIndexAt(-100, 362, 5)).toBe(0);
    expect(tabIndexAt(181, 362, 5)).toBe(2);
    expect(tabIndexAt(900, 362, 5)).toBe(4);
  });
  it('mirrors the logical target for RTL while keeping the highlight under the finger', () => {
    expect(tabIndexAt(10, 362, 5, true)).toBe(4);
    expect(tabIndexAt(352, 362, 5, true)).toBe(0);
    expect(tabHighlightPosition(4, 362, 5, true)).toBe(2);
    expect(draggedTabHighlight(-100, 362, 5)).toBe(2);
    expect(draggedTabHighlight(1000, 362, 5)).toBe(282);
  });
  it('ignores gestures until layout is measured and includes the floating gap in scroll clearance', () => {
    expect(tabIndexAt(10, 0, 5)).toBeNull();
    expect(tabIndexAt(10, 362, 0)).toBeNull();
    expect(tabIndexAt(NaN, 362, 5)).toBeNull();
    expect(floatingTabClearance(34)).toBe(82);
    expect(floatingTabClearance(0)).toBe(72);
    expect(floatingTabClearance(24, 'android')).toBe(88);
  });
});

describe('sliding between tabs', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockReduceMotion = false;
    mockGestures.length = 0;
    jest.clearAllMocks();
    jest.spyOn(Animated, 'spring').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  });
  afterEach(() => { act(() => tree?.unmount()); jest.restoreAllMocks(); });
  const layout = () => act(() => tree.root.findByProps({ testID: 'floating-glass-tabs' }).props.onLayout({ nativeEvent: { layout: { width: 362 } } }));
  const gesture = () => mockGestures[mockGestures.length - 1];
  const buttons = () => tree.root.findAll(node => typeof node.props.accessibilityLabel === 'string' && typeof node.props.onPress === 'function');
  function renderMenu(onSelect = jest.fn(), selectedIndex = 0) {
    act(() => { tree = create(<FloatingGlassMenu items={items} insets={{ bottom: 34, left: 0, right: 0 }} selectedIndex={selectedIndex} onSelect={onSelect} />); });
    layout();
    return onSelect;
  }

  it('previews multiple tabs under the finger and navigates only once on release', () => {
    const onSelect = renderMenu();
    const pan = gesture();
    act(() => pan.onStart({ x: 40 }));
    act(() => pan.onUpdate({ x: 180 }));
    act(() => pan.onUpdate({ x: 340 }));
    expect(onSelect).not.toHaveBeenCalled();
    act(() => pan.onEnd({ x: 340 }, true));
    act(() => pan.onFinalize({}, true));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('restores the current tab after an interrupted drag without navigating', () => {
    const onSelect = renderMenu(jest.fn(), 1);
    const pan = gesture();
    act(() => pan.onStart({ x: 100 }));
    act(() => pan.onUpdate({ x: 330 }));
    act(() => pan.onFinalize({}, false));
    expect(onSelect).not.toHaveBeenCalled();
    expect(Animated.spring).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 72 }));
  });

  it('keeps each tab individually accessible and tappable', () => {
    const onSelect = renderMenu();
    expect(buttons().map(button => button.props.accessibilityLabel)).toEqual(items.map(item => item.label));
    expect(buttons()[0].props.accessibilityState.selected).toBe(true);
    act(() => buttons()[2].props.onPress());
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('supports finger sliding with Reduce Motion without adding spring animations', () => {
    mockReduceMotion = true;
    const onSelect = renderMenu();
    act(() => gesture().onStart({ x: 45 }));
    act(() => gesture().onEnd({ x: 240 }, true));
    expect(onSelect).toHaveBeenCalledWith(3);
    expect(Animated.spring).not.toHaveBeenCalled();
  });

  function renderNavigator(prevented = false) {
    const navigation = { emit: jest.fn(() => ({ defaultPrevented: prevented })), dispatch: jest.fn() };
    const state = { key: 'main-tabs', index: 0, routes: items.map(item => ({ key: item.key, name: item.key, params: { existing: true } })) };
    const descriptors = Object.fromEntries(items.map(item => [item.key, { options: { tabBarLabel: item.label } }]));
    act(() => { tree = create(<FloatingGlassTabBar {...{ state, descriptors, navigation, insets: { top: 0, bottom: 34, left: 0, right: 0 } } as any} />); });
    layout();
    return navigation;
  }

  it('honors prevented tab presses when releasing a slide', () => {
    const navigation = renderNavigator(true);
    act(() => gesture().onStart({ x: 40 }));
    act(() => gesture().onEnd({ x: 330 }, true));
    expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'Profile', canPreventDefault: true });
    expect(navigation.dispatch).not.toHaveBeenCalled();
  });

  it('navigates within the correct tab navigator while preserving route parameters', () => {
    const navigation = renderNavigator();
    act(() => buttons()[2].props.onPress());
    expect(navigation.dispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'Try On', merge: true }, target: 'main-tabs' });
    expect(mockReportHeight).toHaveBeenCalledWith(82);
  });

  it('emits a repeat tap and a long press without resetting the active route', () => {
    const navigation = renderNavigator();
    const button = buttons()[0];
    act(() => button.props.onPress());
    act(() => button.props.onLongPress());
    expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'Discover', canPreventDefault: true });
    expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabLongPress', target: 'Discover' });
    expect(navigation.dispatch).not.toHaveBeenCalled();
  });
});
