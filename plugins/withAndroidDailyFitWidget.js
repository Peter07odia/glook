const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withAndroidManifest,
  withMainApplication,
  AndroidConfig,
} = require('@expo/config-plugins');

/**
 * Expo config plugin that adds the Android Daily Fit home-screen widget.
 *
 * It is written as a plugin (rather than committed android/ edits) so it survives
 * `expo prebuild --clean`. On prebuild it:
 *   1. Copies the widget's Kotlin sources into the app's java tree.
 *   2. Copies the widget's res/ (layout, xml, drawable, values) into the app res.
 *   3. Registers the AppWidgetProvider <receiver> in AndroidManifest.xml.
 *   4. Registers WidgetBridgePackage in MainApplication's package list so the
 *      React Native bridge module (WidgetBridge) is available to JS.
 *
 * Source of truth for the native code lives in plugins/android-widget/.
 */

const WIDGET_PACKAGE = 'com.glook.mobile.widget';
const PROVIDER_CLASS = `${WIDGET_PACKAGE}.DailyFitWidgetProvider`;
const SOURCE_ROOT = path.join(__dirname, 'android-widget');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

/** Copy Kotlin sources and res/ into the generated android project. */
const withWidgetSources = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const androidMain = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
      );

      // Kotlin sources -> app/src/main/java/com/glook/mobile/widget/
      copyDir(
        path.join(SOURCE_ROOT, 'java'),
        path.join(androidMain, 'java'),
      );

      // Resources -> app/src/main/res/ (merges into existing res dirs)
      copyDir(
        path.join(SOURCE_ROOT, 'res'),
        path.join(androidMain, 'res'),
      );

      return cfg;
    },
  ]);

/** Add the AppWidgetProvider receiver to AndroidManifest.xml. */
const withWidgetReceiver = (config) =>
  withAndroidManifest(config, (cfg) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      cfg.modResults,
    );

    application.receiver = application.receiver || [];

    const alreadyAdded = application.receiver.some(
      (r) => r.$?.['android:name'] === PROVIDER_CLASS,
    );
    if (!alreadyAdded) {
      application.receiver.push({
        $: {
          'android:name': PROVIDER_CLASS,
          'android:exported': 'false',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name':
                    'android.appwidget.action.APPWIDGET_UPDATE',
                },
              },
            ],
          },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.appwidget.provider',
              'android:resource': '@xml/daily_fit_widget_info',
            },
          },
        ],
      });
    }

    return cfg;
  });

/** Register WidgetBridgePackage in MainApplication's getPackages(). */
const withWidgetPackageRegistration = (config) =>
  withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    const importLine = `import ${WIDGET_PACKAGE}.WidgetBridgePackage`;

    if (!contents.includes(importLine)) {
      // Insert the import after the package declaration.
      contents = contents.replace(
        /(package com\.glook\.mobile\s*\n)/,
        `$1\n${importLine}\n`,
      );
    }

    if (!contents.includes('WidgetBridgePackage()')) {
      // Add the package inside the PackageList(this).packages.apply { ... } block.
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        '$1\n              add(WidgetBridgePackage())',
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });

module.exports = (config) => {
  config = withWidgetSources(config);
  config = withWidgetReceiver(config);
  config = withWidgetPackageRegistration(config);
  return config;
};
