import { NativeModules, Platform } from 'react-native';

type WidgetBridgeModule = {
  setWidgetConfiguration?: (config: {
    widgetToken?: string | null;
    widgetEndpoint?: string | null;
    supabaseUrl?: string | null;
  }) => Promise<void>;
  setWidgetSnapshot?: (snapshot: Record<string, unknown>) => Promise<void>;
  setWidgetWeather?: (weather: Record<string, unknown>) => Promise<void>;
  reloadDailyFitWidget?: () => Promise<void>;
};

const nativeWidgetBridge = NativeModules.WidgetBridge as WidgetBridgeModule | undefined;

const canUseNativeWidgetBridge = () => Platform.OS === 'ios' && Boolean(nativeWidgetBridge);

export async function setDailyFitWidgetConfiguration(config: {
  widgetToken?: string | null;
  widgetEndpoint?: string | null;
  supabaseUrl?: string | null;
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
