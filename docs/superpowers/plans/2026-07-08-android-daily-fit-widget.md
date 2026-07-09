# Android Daily Fit Widget — Implementation Plan (2026-07-08)

## Goal
Bring the Daily Fit home-screen widget to Android at **full parity** with the iOS
`GlookDailyFitWidget` (hero try-on image + item-card grid + weather pill + Glook
wordmark, tap-to-open). Mirror the existing iOS data model: the RN app pushes a
snapshot to shared storage; the native widget renders from that storage. Delivered
as an **Expo config plugin** so it survives `expo prebuild`.

## Key constraint that shapes the design
`AppWidgetProvider` renders `RemoteViews`, which **cannot run arbitrary async
code** (no equivalent of the iOS extension's in-widget `URLSession` fetch +
ImageIO downsample). Therefore, unlike iOS where the *widget extension* fetches
and downsamples images, on **Android the app (JS + native module) must push
already-usable data**:
- The hero try-on image and each item thumbnail are downloaded + resized **by the
  native module** when the snapshot is pushed, saved as local PNG/JPEG files, and
  the widget just loads those files into `ImageView`s via `RemoteViews`.
- This keeps the widget itself cheap and reliable, and avoids the RemoteViews
  bitmap size limits (the 1MB Binder transaction cap) by referencing files/URIs
  rather than embedding large bitmaps in the RemoteViews payload.

## Data contract (must match iOS exactly, so no JS call sites change)
Shared storage on Android = `SharedPreferences` file `glook_daily_fit_widget`
(the Android analog of the iOS App Group `UserDefaults`). Keys mirror iOS:
- `widgetToken`, `widgetEndpoint`, `supabaseUrl`, `userId` (config)
- `latestSnapshot` — JSON string of the snapshot object
- `latestWeather` — JSON string of the weather object

Snapshot shape pushed by JS (already sent today, unchanged):
```
{ date, status, outfit: { name, items: [{name, category, image|imageUrl, styleMetadata}], weather? }?,
  scheduledGenerationAt?, revealAt? }
```
Native module resolves `outfit.resultImageUrl` / item images to local files when
present, then the widget renders. When no ready image exists, render the fallback
layout (status + outfit name + item tiles), matching iOS `fallbackContent`.

## Files to create/change

### 1. JS bridge — allow Android (`src/services/widgetBridge.ts`)
- Change `canUseNativeWidgetBridge()` from `Platform.OS === 'ios'` to
  `(Platform.OS === 'ios' || Platform.OS === 'android') && Boolean(nativeWidgetBridge)`.
- No signature changes — the Android native module exports the same 5 methods.
- Audit `widgetAutomationService.ts`: several methods early-return on
  `Platform.OS !== 'ios'` (e.g. `syncForAuthenticatedUser`, `refreshWidget`
  weather branch). Relax those to include Android **carefully** — weather fetch
  and registration should run on Android too. This is the main JS-side risk area;
  change deliberately and keep the existing iOS behavior identical.

### 2. Android native module (Kotlin) — `WidgetBridgeModule.kt` + package
Injected by the config plugin into `android/app/src/main/java/com/glook/mobile/widget/`.
- `WidgetBridgeModule` (ReactContextBaseJavaModule) exporting:
  `setWidgetConfiguration`, `getWidgetConfiguration`, `setWidgetSnapshot`,
  `setWidgetWeather`, `reloadDailyFitWidget` — same names/promise semantics as
  `WidgetBridge.m`.
- Writes to `SharedPreferences("glook_daily_fit_widget")`.
- On `setWidgetSnapshot`: parse JSON, download hero + item images
  (OkHttp already available via RN), downsample with `BitmapFactory`
  `inSampleSize`, write to app files dir, store file paths back into the snapshot
  JSON, then trigger widget update.
- `reloadDailyFitWidget`: send `AppWidgetManager` update broadcast for all widget
  ids of the provider.
- `WidgetBridgePackage` (ReactPackage) + registration in the Expo plugin.

### 3. AppWidgetProvider + layout (`DailyFitWidgetProvider.kt` + XML)
- `DailyFitWidgetProvider extends AppWidgetProvider`, `onUpdate` reads
  SharedPreferences snapshot, builds `RemoteViews` from the parity layout, loads
  image files into the hero + grid `ImageView`s, sets weather text/icon, sets a
  `PendingIntent` deep link (`colorsoflife://tryon-result/<id>?date=<planDate>`
  or `colorsoflife://try-on`).
- `res/layout/daily_fit_widget.xml` — medium widget (4x2) reproducing the iOS
  three-column layout: hero | details+grid | brand/weather panel.
- `res/xml/daily_fit_widget_info.xml` — `appwidget-provider` (minWidth/minHeight
  ~ systemMedium, `resizeMode`, `updatePeriodMillis=0` since app-driven,
  `previewLayout`).
- `res/drawable/` — Glook wordmark (reuse the PNG already in the iOS asset
  catalog: `ios/GlookDailyFitWidget/Assets.xcassets/.../glook-lettering.png`),
  status/weather vector icons, rounded backgrounds.

### 4. Expo config plugin — `plugins/withAndroidDailyFitWidget.js`
- `withAndroidManifest`: add the `<receiver>` for `DailyFitWidgetProvider` with
  `APPWIDGET_UPDATE` intent-filter + meta-data pointing at the provider info xml.
- `withDangerousMod` (or `withMainApplication`): copy the Kotlin sources, layouts,
  and drawables into the generated `android/` tree at prebuild, and register
  `WidgetBridgePackage` in the RN package list.
- Add `"./plugins/withAndroidDailyFitWidget"` to `plugins` in `app.config.js`.

### 5. Tests
- Extend/mirror existing source-level tests
  (`tests/widget-layout-source.test.js`, `widget-auth-lifecycle-source.test.js`)
  to assert the Android provider/layout/plugin exist and reference the right keys.
- Update `widgetBridge` unit expectations for the relaxed platform gate.
- `npx tsc --noEmit` + `npm test` must pass.

## Explicitly out of scope for v1
- Android weather symbol → icon mapping beyond a small set (mirror the iOS
  `weatherIconColor` buckets: sun/rain/snow/default).
- Configurable widget sizes beyond the single medium family.
- Any change to Edge Functions or Supabase schema (the existing
  `widget-daily-look` / registration functions already work cross-platform).

## Risks / honest caveats
- **Cannot be device-tested from here.** RemoteViews layout, image loading, and
  the home-screen add flow must be verified on a physical Android device or
  emulator after an EAS build. I can guarantee compile-level correctness and
  source/plugin wiring, not pixel parity, without a device.
- **RemoteViews ≠ SwiftUI.** The iOS layout uses `GeometryReader` proportional
  widths; Android will approximate with weighted `LinearLayout`. Visual parity
  will be close, not identical.
- **Binder 1MB limit**: images must be loaded from files/URIs, not embedded as
  large bitmaps in the RemoteViews — the plan does this, but it's the classic
  Android-widget footgun to watch.
- **Prebuild ordering**: the config plugin must run cleanly on a fresh
  `expo prebuild --clean`; committed `android/` edits would otherwise be lost.

## Sequencing
1. JS gate relaxation + service audit (small, reviewable).
2. Config plugin skeleton + manifest receiver.
3. Native module (config/snapshot/weather/reload + image handling).
4. Provider + layouts + drawables.
5. Tests + `tsc` + `npm test`.
6. Hand off for EAS build + on-device verification.
