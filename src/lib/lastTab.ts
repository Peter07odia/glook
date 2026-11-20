import AsyncStorage from '@react-native-async-storage/async-storage';
import type { InitialState, NavigationState, PartialState } from '@react-navigation/native';

// iOS terminates backgrounded apps under memory pressure; reopening then starts
// from scratch. Remember which main tab was open so a relaunch lands there.
// Only the tab name is kept: tab params carry one-shot triggers (editNonce,
// outfit, product…) that must not replay on a cold start.

const STORAGE_KEY = 'navigation.lastMainTab.v1';

export const MAIN_TABS = ['Discover', 'Search', 'TryOn', 'Wardrobe', 'Profile'] as const;
export type MainTab = (typeof MAIN_TABS)[number];

const isMainTab = (value: unknown): value is MainTab =>
  typeof value === 'string' && (MAIN_TABS as readonly string[]).includes(value);

type AnyState = NavigationState | PartialState<NavigationState> | undefined;

export function activeMainTab(state: AnyState): MainTab | null {
  const main = state?.routes.find(route => route.name === 'Main');
  const tabs = main?.state as AnyState;
  if (!tabs?.routes.length) return null;
  const focused = tabs.routes[tabs.index ?? 0];
  return isMainTab(focused?.name) ? focused.name : null;
}

export function initialStateForTab(tab: MainTab): InitialState {
  return { routes: [{ name: 'Main', state: { routes: [{ name: tab }] } }] };
}

let lastSaved: MainTab | null = null;

export async function saveLastTab(state: AnyState): Promise<void> {
  const tab = activeMainTab(state);
  if (!tab || tab === lastSaved) return;
  lastSaved = tab;
  await AsyncStorage.setItem(STORAGE_KEY, tab);
}

export async function loadLastTab(): Promise<MainTab | null> {
  const value = await AsyncStorage.getItem(STORAGE_KEY);
  if (!isMainTab(value)) return null;
  lastSaved = value;
  return value;
}
