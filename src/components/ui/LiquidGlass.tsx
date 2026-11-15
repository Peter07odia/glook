import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { GlassViewProps } from 'expo-glass-effect';
import { colors } from '../../constants/colors';

// Do not load the native view manager in an older development client or on
// Android. OS version alone cannot tell us which SDK compiled the binary.
function getNativeGlassView(): React.ComponentType<GlassViewProps> | null {
  if (Platform.OS !== 'ios') return null;
  const module = requireOptionalNativeModule('ExpoGlassEffect');
  if (!module?.isLiquidGlassAvailable || !module?.isGlassEffectAPIAvailable) return null;
  return require('expo-glass-effect').GlassView;
}

const NativeGlassView = getNativeGlassView();
const GlassPreferences = createContext({ useNativeGlass: false, reduceMotion: true });

export function LiquidGlassProvider({ children }: React.PropsWithChildren) {
  // Start conservatively while the system accessibility settings resolve.
  const [reduceTransparency, setReduceTransparency] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    let transparencyChanged = false;
    let motionChanged = false;
    const transparency = AccessibilityInfo.addEventListener('reduceTransparencyChanged', value => {
      transparencyChanged = true;
      setReduceTransparency(value);
    });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      motionChanged = true;
      setReduceMotion(value);
    });
    if (Platform.OS === 'ios') {
      void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
        if (active && !transparencyChanged) setReduceTransparency(value);
      }).catch(() => {});
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !motionChanged) setReduceMotion(value);
    }).catch(() => {});
    return () => { active = false; transparency.remove(); motion.remove(); };
  }, []);

  return (
    <GlassPreferences.Provider value={{
      useNativeGlass: !!NativeGlassView && !reduceTransparency,
      reduceMotion,
    }}>
      {children}
    </GlassPreferences.Provider>
  );
}

export const useLiquidGlassPreferences = () => useContext(GlassPreferences);

type SurfaceProps = ViewProps & {
  tone?: 'neutral' | 'action' | 'selection';
  interactive?: boolean;
};

/** The real UIGlassEffect material on supported iOS builds, solid elsewhere. */
export function LiquidGlassSurface({ tone = 'neutral', interactive = false, style, ...props }: SurfaceProps) {
  const { useNativeGlass, reduceMotion } = useLiquidGlassPreferences();
  if (useNativeGlass && NativeGlassView) {
    return (
      <NativeGlassView
        {...props}
        style={[style, styles.native]}
        glassEffectStyle="regular"
        colorScheme={tone === 'action' ? 'dark' : 'light'}
        tintColor={tone === 'action' ? 'rgba(17, 24, 39, 0.65)' : tone === 'selection' ? 'rgba(17, 24, 39, 0.14)' : undefined}
        isInteractive={interactive && !reduceMotion}
      />
    );
  }
  return <View {...props} style={[style, tone === 'action' ? styles.action : tone === 'selection' ? styles.selection : styles.neutral]} />;
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  children: React.ReactNode;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  tone?: 'neutral' | 'action';
};

export function LiquidGlassButton({
  children, style, tone = 'neutral', disabled, accessibilityState, ...props
}: ButtonProps) {
  const radius = StyleSheet.flatten(style)?.borderRadius ?? 25;
  const gap = StyleSheet.flatten(style)?.gap ?? 0;
  return (
    <LiquidGlassSurface style={[styles.button, style]} tone={tone} interactive={!disabled} accessible={false}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.buttonContent, { gap }]}
      >
        {children}
      </View>
      <Pressable
        {...props}
        disabled={disabled}
        accessibilityRole={props.accessibilityRole ?? 'button'}
        accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
        style={({ pressed }) => [
          StyleSheet.absoluteFill,
          { borderRadius: radius },
          disabled && styles.disabled,
          pressed && (tone === 'action' ? styles.pressedAction : styles.pressedNeutral),
        ]}
      />
    </LiquidGlassSurface>
  );
}

const styles = StyleSheet.create({
  // Alpha on a GlassView or an ancestor interferes with UIVisualEffectView.
  native: { backgroundColor: 'transparent', borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  neutral: { backgroundColor: '#FFFFFF' },
  action: { backgroundColor: colors.primary },
  selection: { backgroundColor: '#E1E2E5' },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  disabled: { backgroundColor: 'rgba(255, 255, 255, 0.2)' },
  pressedNeutral: { backgroundColor: 'rgba(17, 24, 39, 0.08)' },
  pressedAction: { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
});
