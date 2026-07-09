const fs = require('fs');
const path = require('path');

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));

const WIDGET_DIR = 'plugins/android-widget';
const JAVA_DIR = `${WIDGET_DIR}/java/com/glook/mobile/widget`;
const RES_DIR = `${WIDGET_DIR}/res`;

describe('Android Daily Fit widget source contract', () => {
  it('ships the native bridge module mirroring the iOS method surface', () => {
    const module = read(`${JAVA_DIR}/WidgetBridgeModule.kt`);
    // Same 5 methods the iOS WidgetBridge exposes, so shared JS drives both.
    for (const method of [
      'fun setWidgetConfiguration',
      'fun getWidgetConfiguration',
      'fun setWidgetSnapshot',
      'fun setWidgetWeather',
      'fun reloadDailyFitWidget',
    ]) {
      expect(module).toContain(method);
    }
    // Module name must be "WidgetBridge" to match NativeModules.WidgetBridge in JS.
    expect(module).toContain('override fun getName(): String = "WidgetBridge"');
  });

  it('pre-caches hero and item images to local files at iOS-matching sizes', () => {
    const module = read(`${JAVA_DIR}/WidgetBridgeModule.kt`);
    // Hero 640px, items 256px — same downsample targets as the iOS widget.
    expect(module).toContain('cacheImage(reactContext, resultUrl, 640)');
    expect(module).toContain('cacheImage(reactContext, url, 256)');
    expect(exists(`${JAVA_DIR}/WidgetImageLoader.kt`)).toBe(true);
  });

  it('registers the bridge package for React Native', () => {
    const pkg = read(`${JAVA_DIR}/WidgetBridgePackage.kt`);
    expect(pkg).toContain('class WidgetBridgePackage : ReactPackage');
    expect(pkg).toContain('WidgetBridgeModule(reactContext)');
  });

  it('uses one shared storage name across bridge and provider', () => {
    const storage = read(`${JAVA_DIR}/WidgetStorage.kt`);
    expect(storage).toContain('const val PREFS_NAME = "glook_daily_fit_widget"');
  });

  it('renders the three-zone parity layout in the provider', () => {
    const provider = read(`${JAVA_DIR}/DailyFitWidgetProvider.kt`);
    expect(provider).toContain('class DailyFitWidgetProvider : AppWidgetProvider');
    expect(provider).toContain('bindHero');
    expect(provider).toContain('bindItemGrid');
    expect(provider).toContain('bindWeather');
    // Deep link matches the iOS widgetURL scheme.
    expect(provider).toContain('colorsoflife://tryon-result/');
    expect(provider).toContain('colorsoflife://try-on');
  });

  it('provides the layout, provider-info, and brand assets', () => {
    expect(exists(`${RES_DIR}/layout/daily_fit_widget.xml`)).toBe(true);
    expect(exists(`${RES_DIR}/xml/daily_fit_widget_info.xml`)).toBe(true);
    expect(exists(`${RES_DIR}/drawable/glook_wordmark.png`)).toBe(true);

    const layout = read(`${RES_DIR}/layout/daily_fit_widget.xml`);
    // Editorial copy parity with iOS.
    expect(layout).toContain("TODAY'S LOOK");
    expect(layout).toContain('TRY ON');
    // Four item slots for the 2x2 grid.
    for (let i = 0; i < 4; i += 1) {
      expect(layout).toContain(`@+id/widget_item_${i}`);
    }
  });

  it('drives updates from the app (updatePeriodMillis=0)', () => {
    const info = read(`${RES_DIR}/xml/daily_fit_widget_info.xml`);
    expect(info).toContain('android:updatePeriodMillis="0"');
    expect(info).toContain('@layout/daily_fit_widget');
  });
});

describe('Android widget config plugin contract', () => {
  const plugin = read('plugins/withAndroidDailyFitWidget.js');

  it('copies sources, registers the receiver, and wires the package', () => {
    expect(plugin).toContain('withDangerousMod');
    expect(plugin).toContain('withAndroidManifest');
    expect(plugin).toContain('withMainApplication');
    // Provider class is composed from WIDGET_PACKAGE + '.DailyFitWidgetProvider'.
    expect(plugin).toContain("const WIDGET_PACKAGE = 'com.glook.mobile.widget'");
    expect(plugin).toContain('.DailyFitWidgetProvider');
    expect(plugin).toContain('android.appwidget.action.APPWIDGET_UPDATE');
    expect(plugin).toContain('add(WidgetBridgePackage())');
  });

  it('is registered in app.config.js plugins', () => {
    const appConfig = read('app.config.js');
    expect(appConfig).toContain('./plugins/withAndroidDailyFitWidget');
  });
});
