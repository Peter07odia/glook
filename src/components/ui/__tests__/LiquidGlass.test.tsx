import React from 'react';
import * as ReactNative from 'react-native';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

let mockGlassModule: Record<string, boolean> | null;
jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn(() => mockGlassModule) }));
jest.mock('expo-glass-effect', () => ({ GlassView: 'NativeLiquidGlass' }));

// Reload the capability check to model different installed native binaries,
// while sharing React and the renderer across those isolated module loads.
function loadGlass() {
  let glass!: typeof import('../LiquidGlass');
  jest.isolateModules(() => {
    jest.doMock('react', () => React);
    jest.doMock('react-native', () => ReactNative);
    glass = require('../LiquidGlass');
  });
  return glass;
}

describe('native Liquid Glass and accessibility fallbacks', () => {
  let tree: ReactTestRenderer;
  let listeners: Record<string, (value: boolean) => void>;
  let remove: jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockGlassModule = { isLiquidGlassAvailable: true, isGlassEffectAPIAvailable: true };
    jest.replaceProperty(Platform, 'OS', 'ios');
    listeners = {};
    remove = jest.fn();
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((event: string, listener: (value: boolean) => void) => {
      listeners[event] = listener;
      return { remove };
    }) as any);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    jest.restoreAllMocks();
  });

  async function renderButton(onPress = jest.fn(), disabled = false) {
    const { LiquidGlassProvider, LiquidGlassButton } = loadGlass();
    await act(async () => {
      tree = create(
        <LiquidGlassProvider>
          <LiquidGlassButton accessibilityLabel="Try on outfit" tone="action" disabled={disabled} onPress={onPress}>
            <Text>Try On Outfit</Text>
          </LiquidGlassButton>
        </LiquidGlassProvider>,
      );
    });
  }
  const nativeViews = () => tree.root.findAllByType('NativeLiquidGlass' as any);
  const button = () => tree.root.findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')[0];

  it('renders UIGlassEffect with full alpha and retains the action and accessible label', async () => {
    const onPress = jest.fn();
    await renderButton(onPress);
    const glass = nativeViews()[0];
    expect(glass.props.glassEffectStyle).toBe('regular');
    expect(glass.props.colorScheme).toBe('dark');
    expect(glass.props.isInteractive).toBe(true);
    expect(StyleSheet.flatten(glass.props.style).opacity).toBeUndefined();
    expect(StyleSheet.flatten(glass.props.style).backgroundColor).toBe('transparent');
    expect(button().props.accessibilityLabel).toBe('Try on outfit');
    act(() => button().props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['older development client', null],
    ['unsupported OS or compiler', { isLiquidGlassAvailable: false, isGlassEffectAPIAvailable: true }],
    ['missing native API', { isLiquidGlassAvailable: true, isGlassEffectAPIAvailable: false }],
  ])('keeps solid, usable controls for %s', async (_reason, capability) => {
    mockGlassModule = capability;
    await renderButton();
    expect(nativeViews()).toHaveLength(0);
    expect(tree.root.findByType(Text).props.children).toBe('Try On Outfit');
    expect(button().props.accessibilityState.disabled).toBe(false);
  });

  it('uses the solid fallback on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderButton();
    expect(nativeViews()).toHaveLength(0);
    expect(AccessibilityInfo.isReduceTransparencyEnabled).not.toHaveBeenCalled();
  });

  it('responds to Reduce Transparency without changing button behavior', async () => {
    await renderButton();
    act(() => listeners.reduceTransparencyChanged(true));
    expect(nativeViews()).toHaveLength(0);
    expect(button().props.accessibilityLabel).toBe('Try on outfit');
    act(() => listeners.reduceTransparencyChanged(false));
    expect(nativeViews()).toHaveLength(1);
  });

  it('respects Reduce Transparency already enabled when the app opens', async () => {
    jest.mocked(AccessibilityInfo.isReduceTransparencyEnabled).mockResolvedValue(true);
    await renderButton();
    expect(nativeViews()).toHaveLength(0);
  });

  it('keeps the glass material but stops native interaction effects for Reduce Motion', async () => {
    await renderButton();
    act(() => listeners.reduceMotionChanged(true));
    expect(nativeViews()).toHaveLength(1);
    expect(nativeViews()[0].props.isInteractive).toBe(false);
    act(() => listeners.reduceMotionChanged(false));
    expect(nativeViews()[0].props.isInteractive).toBe(true);
  });

  it('marks disabled actions and removes native interactive effects', async () => {
    await renderButton(jest.fn(), true);
    expect(button().props.disabled).toBe(true);
    expect(button().props.accessibilityState.disabled).toBe(true);
    expect(nativeViews()[0].props.isInteractive).toBe(false);
  });

  it('removes system accessibility listeners on unmount', async () => {
    await renderButton();
    act(() => tree.unmount());
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
