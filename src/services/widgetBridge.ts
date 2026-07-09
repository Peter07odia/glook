import { NativeModules, Platform } from 'react-native';

type WidgetBridgeModule = {
  getWidgetConfiguration?: () => Promise<{
    isConfigured?: boolean;
    userId?: string | null;
  }>;
  setWidgetConfiguration?: (config: {
    widgetToken?: string | null;
    widgetEndpoint?: string | null;
    supabaseUrl?: string | null;
    userId?: string | null;
  }) => Promise<void>;
  setWidgetSnapshot?: (snapshot: Record<string, unknown>) => Promise<void>;
  setWidgetWeather?: (weather: Record<string, unknown>) => Promise<void>;
  reloadDailyFitWidget?: () => Promise<void>;
};

const nativeWidgetBridge = NativeModules.WidgetBridge as WidgetBridgeModule | undefined;

// The native WidgetBridge module is implemented on both iOS (WidgetBridge.swift)
// and Android (WidgetBridgeModule.kt). Both expose the same method surface, so
// the JS layer treats them identically.
const canUseNativeWidgetBridge = () =>
  (Platform.OS === 'ios' || Platform.OS === 'android') && Boolean(nativeWidgetBridge);

export async function getDailyFitWidgetConfiguration(): Promise<{
  isConfigured: boolean;
  userId: string | null;
}> {
  if (!canUseNativeWidgetBridge() || !nativeWidgetBridge?.getWidgetConfiguration) {
    return { isConfigured: false, userId: null };
  }
  const config = await nativeWidgetBridge.getWidgetConfiguration();
  return {
    isConfigured: config?.isConfigured === true,
    userId: typeof config?.userId === 'string' ? config.userId : null,
  };
}

export async function setDailyFitWidgetConfiguration(config: {
  widgetToken?: string | null;
  widgetEndpoint?: string | null;
  supabaseUrl?: string | null;
  userId?: string | null;
}) {
  if (!canUseNativeWidgetBridge() || !nativeWidgetBridge?.setWidgetConfiguration) return;
  await nativeWidgetBridge.setWidgetConfiguration(config);
}

export async function setDailyFitWidgetSnapshot(snapshot: Record<string, unknown>) {
  if (!canUseNativeWidgetBridge() || !nativeWidgetBridge?.setWidgetSnapshot) return;
  await nativeWidgetBridge.setWidgetSnapshot(snapshot);
}

export async function setDailyFitWidgetWeather(weather: Record<string, unknown>) {
  if (!canUseNativeWidgetBridge() || !nativeWidgetBridge?.setWidgetWeather) return;
  await nativeWidgetBridge.setWidgetWeather(weather);
}

export async function reloadDailyFitWidget() {
  if (!canUseNativeWidgetBridge() || !nativeWidgetBridge?.reloadDailyFitWidget) return;
  await nativeWidgetBridge.reloadDailyFitWidget();
}
