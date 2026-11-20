import React, { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  CommonActions,
  createNavigatorFactory,
  TabRouter,
  useNavigationBuilder,
  type DefaultNavigatorOptions,
  type ParamListBase,
  type TabActionHelpers,
  type TabNavigationState,
  type TabRouterOptions,
} from '@react-navigation/native';
import {
  BottomTabBarHeightContext,
  type BottomTabNavigationEventMap,
  type BottomTabNavigationOptions,
} from '@react-navigation/bottom-tabs';
import { Screen } from '@react-navigation/elements';
import { BottomTabs, BottomTabsScreen } from 'react-native-screens';
import {
  SafeAreaProvider,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context';
import type { BottomTabsScreenProps } from 'react-native-screens/lib/typescript/components/bottom-tabs/BottomTabsScreen.types';
import { colors } from '../constants/colors';

export type NativeTabOptions = BottomTabNavigationOptions & {
  nativeIcon?: BottomTabsScreenProps['icon'];
  nativeSelectedIcon?: BottomTabsScreenProps['selectedIcon'];
};

type Props = DefaultNavigatorOptions<
  ParamListBase,
  TabNavigationState<ParamListBase>,
  NativeTabOptions,
  BottomTabNavigationEventMap
> & TabRouterOptions;

/** Keep the app's window insets while reporting the native bar's actual clearance. */
function NativeTabScene({ insets, children }: React.PropsWithChildren<{ insets: EdgeInsets }>) {
  const nativeInsets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const minimumHeight = (width > height ? 32 : 49) + insets.bottom;
  return (
    <BottomTabBarHeightContext.Provider value={Math.max(minimumHeight, nativeInsets.bottom)}>
      <SafeAreaInsetsContext.Provider value={insets}>
        <View style={styles.scene}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </BottomTabBarHeightContext.Provider>
  );
}

/** React Navigation owns routes/params; UIKit owns the entire bar and its lens interaction.
 * Uses the pinned react-native-screens 4.16 native tabs API already in the binary.
 */
export function NativeTabsNavigator({
  id, initialRouteName, backBehavior, children, screenListeners, screenOptions,
}: Props) {
  const { state, navigation, descriptors, NavigationContent } = useNavigationBuilder<
    TabNavigationState<ParamListBase>, TabRouterOptions, TabActionHelpers<ParamListBase>,
    NativeTabOptions, BottomTabNavigationEventMap
  >(TabRouter, { id, initialRouteName, backBehavior, children, screenListeners, screenOptions });
  const insets = useSafeAreaInsets();
  const focusedKey = state.routes[state.index].key;
  const [loaded, setLoaded] = useState(() => new Set([focusedKey]));
  if (!loaded.has(focusedKey)) setLoaded(new Set([...loaded, focusedKey]));

  return (
    <NavigationContent>
      <BottomTabs
        tabBarTintColor={colors.primary}
        tabBarMinimizeBehavior="never"
        experimentalControlNavigationStateInJS
        onNativeFocusChange={({ nativeEvent: { tabKey } }) => {
          const route = state.routes.find(candidate => candidate.key === tabKey);
          if (!route) return;
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!event.defaultPrevented && route.key !== focusedKey) {
            navigation.dispatch({ ...CommonActions.navigate({ name: route.name, merge: true }), target: state.key });
          }
        }}
      >
        {state.routes.map(route => {
          const descriptor = descriptors[route.key];
          const { options } = descriptor;
          const focused = route.key === focusedKey;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : options.title ?? route.name;
          return (
            <BottomTabsScreen
              key={route.key}
              tabKey={route.key}
              title={label}
              isFocused={focused}
              icon={options.nativeIcon}
              selectedIcon={options.nativeSelectedIcon}
              badgeValue={options.tabBarBadge == null ? undefined : String(options.tabBarBadge)}
              // Hidden tabs stop re-rendering (state updates apply when shown again);
              // cuts background work while the app is open.
              freezeContents
              overrideScrollViewContentInsetAdjustmentBehavior={false}
              specialEffects={{ repeatedTabSelection: { popToRoot: false, scrollToTop: false } }}
            >
              {(options.lazy === false || loaded.has(route.key) || focused) && (
                <SafeAreaProvider>
                  <NativeTabScene insets={insets}>
                    <Screen focused={focused} route={descriptor.route} navigation={descriptor.navigation}
                      headerShown={false} header={<></>}>
                      {descriptor.render()}
                    </Screen>
                  </NativeTabScene>
                </SafeAreaProvider>
              )}
            </BottomTabsScreen>
          );
        })}
      </BottomTabs>
    </NavigationContent>
  );
}

export const createNativeTabsNavigator = createNavigatorFactory<
  TabNavigationState<ParamListBase>, NativeTabOptions, BottomTabNavigationEventMap, typeof NativeTabsNavigator
>(NativeTabsNavigator);

const styles = StyleSheet.create({ scene: { flex: 1 } });
