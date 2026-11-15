import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, I18nManager, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { LiquidGlassSurface, useLiquidGlassPreferences } from '../components/ui/LiquidGlass';
import { colors } from '../constants/colors';
import {
  FLOATING_TAB_HEIGHT, FLOATING_TAB_PADDING, FLOATING_TAB_SIDE_MARGIN,
  draggedTabHighlight, floatingTabBottom, floatingTabClearance,
  tabCellWidth, tabHighlightPosition, tabIndexAt,
} from './floatingTabGeometry';

export type FloatingGlassTabItem = {
  key: string;
  label: string;
  accessibilityLabel?: string;
  testID?: string;
  renderIcon: (focused: boolean, color: string) => React.ReactNode;
};

type MenuProps = {
  items: FloatingGlassTabItem[];
  selectedIndex: number;
  insets: { bottom: number; left: number; right: number };
  onSelect: (index: number) => boolean | void;
  onLongPress?: (index: number) => void;
};

/** Shared by the live navigator and its isolated native visual checks. */
export function FloatingGlassMenu({ items, selectedIndex, insets, onSelect, onLongPress }: MenuProps) {
  const { reduceMotion } = useLiquidGlassPreferences();
  const [width, setWidth] = useState(0);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const highlight = useRef(new Animated.Value(0)).current;
  const dragging = useRef(false);
  const selected = useRef(selectedIndex);
  selected.current = selectedIndex;
  const rtl = I18nManager.isRTL;
  const count = items.length;
  const cell = tabCellWidth(width, count);

  const settle = useCallback((index: number) => {
    highlight.stopAnimation();
    const toValue = tabHighlightPosition(index, width, count, rtl);
    if (reduceMotion) highlight.setValue(toValue);
    else Animated.spring(highlight, { toValue, stiffness: 320, damping: 32, mass: 0.8, useNativeDriver: true }).start();
  }, [highlight, width, count, rtl, reduceMotion]);

  useEffect(() => {
    if (!dragging.current) settle(selectedIndex);
  }, [selectedIndex, settle]);
  useEffect(() => () => highlight.stopAnimation(), [highlight]);

  const choose = useCallback((index: number) => {
    setPreviewIndex(null);
    const accepted = onSelect(index) !== false;
    settle(accepted ? index : selected.current);
  }, [onSelect, settle]);

  const followFinger = useCallback((x: number) => {
    const index = tabIndexAt(x, width, count, rtl);
    if (index === null) return;
    highlight.setValue(draggedTabHighlight(x, width, count));
    setPreviewIndex(previous => previous === index ? previous : index);
  }, [width, count, rtl, highlight]);

  const pan = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-14, 14])
    .maxPointers(1)
    .cancelsTouchesInView(true)
    .onStart(event => {
      dragging.current = true;
      highlight.stopAnimation();
      followFinger(event.x);
    })
    .onUpdate(event => followFinger(event.x))
    .onEnd((event, success) => {
      dragging.current = false;
      const index = success ? tabIndexAt(event.x, width, count, rtl) : null;
      if (index === null) { setPreviewIndex(null); settle(selected.current); }
      else choose(index);
    })
    .onFinalize((_event, success) => {
      if (!success && dragging.current) {
        dragging.current = false;
        setPreviewIndex(null);
        settle(selected.current);
      }
    }), [followFinger, highlight, width, count, rtl, settle, choose]);

  const visualItems = rtl ? [...items].reverse() : items;
  return (
    <View pointerEvents="box-none" style={[
      styles.position,
      { bottom: floatingTabBottom(insets.bottom, Platform.OS), left: FLOATING_TAB_SIDE_MARGIN + insets.left, right: FLOATING_TAB_SIDE_MARGIN + insets.right },
    ]}>
      <GestureDetector gesture={pan}>
        <View
          collapsable={false}
          testID="floating-glass-tabs"
          onLayout={event => setWidth(event.nativeEvent.layout.width)}
          style={styles.shell}
        >
          <LiquidGlassSurface pointerEvents="none" style={styles.background} />
          {cell > 0 && (
            <Animated.View pointerEvents="none" testID="floating-tab-highlight" style={[
              styles.highlight,
              { width: Math.max(0, cell - 4), transform: [{ translateX: highlight }] },
            ]}>
              <LiquidGlassSurface tone="selection" style={styles.highlightMaterial} pointerEvents="none" />
            </Animated.View>
          )}
          <View style={styles.items}>
            {visualItems.map(item => {
              const index = items.indexOf(item);
              const focused = (previewIndex ?? selectedIndex) === index;
              const color = focused ? colors.primary : '#626874';
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole={Platform.OS === 'ios' ? 'button' : 'tab'}
                  accessibilityLabel={item.accessibilityLabel ?? item.label}
                  accessibilityState={{ selected: selectedIndex === index }}
                  testID={item.testID}
                  onPress={() => { if (!dragging.current) choose(index); }}
                  onLongPress={() => onLongPress?.(index)}
                  style={styles.item}
                >
                  <View pointerEvents="none" style={styles.icon}>{item.renderIcon(focused, color)}</View>
                  <Text numberOfLines={1} style={[styles.label, { color }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

export function FloatingGlassTabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  useEffect(() => { reportHeight?.(floatingTabClearance(insets.bottom, Platform.OS)); }, [reportHeight, insets.bottom]);

  const items = state.routes.map(route => {
    const { options } = descriptors[route.key];
    return {
      key: route.key,
      label: typeof options.tabBarLabel === 'string' ? options.tabBarLabel : options.title ?? route.name,
      accessibilityLabel: options.tabBarAccessibilityLabel,
      testID: options.tabBarTestID,
      renderIcon: (focused: boolean, color: string) => options.tabBarIcon?.({ focused, color, size: 25 }),
    };
  });
  const select = useCallback((index: number) => {
    const route = state.routes[index];
    if (!route) return false;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) return false;
    if (state.index !== index) {
      navigation.dispatch({ ...CommonActions.navigate({ name: route.name, merge: true }), target: state.key });
    }
    return true;
  }, [state, navigation]);

  return <FloatingGlassMenu items={items} selectedIndex={state.index} insets={insets} onSelect={select}
    onLongPress={index => navigation.emit({ type: 'tabLongPress', target: state.routes[index].key })} />;
}

const styles = StyleSheet.create({
  position: { position: 'absolute', alignItems: 'center' },
  shell: {
    width: '100%', maxWidth: 560, height: FLOATING_TAB_HEIGHT, borderRadius: FLOATING_TAB_HEIGHT / 2,
    shadowColor: '#242039', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.17, shadowRadius: 18,
    elevation: 8,
  },
  background: { ...StyleSheet.absoluteFillObject, borderRadius: FLOATING_TAB_HEIGHT / 2 },
  highlight: { position: 'absolute', left: FLOATING_TAB_PADDING, top: 6, bottom: 6, borderRadius: 26 },
  highlightMaterial: { flex: 1, borderRadius: 26 },
  items: { flex: 1, flexDirection: 'row', direction: 'ltr', padding: FLOATING_TAB_PADDING },
  item: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 28 },
  icon: { height: 30, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 10, lineHeight: 13, fontWeight: '600' },
});
