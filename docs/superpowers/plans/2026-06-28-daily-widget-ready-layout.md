# Daily Widget Ready Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render the medium iOS widget with Glook branding, direct WeatherAPI condition and temperature data, a full-body try-on, and a larger 2x2 worn-item grid.

**Architecture:** Add a structured weather snapshot to `PlannedOutfit` JSON and populate it from the exact-date WeatherAPI forecast before planner results are saved. WidgetKit decodes that snapshot without making its own location or weather request, displays the bundled Glook wordmark, and renders stable fixed-size content while retaining the existing image-downsampling protection.

**Tech Stack:** Expo/React Native, TypeScript, Jest, WeatherAPI, Supabase JSONB snapshots, SwiftUI, WidgetKit, ImageIO.

---

## File Structure

- Create `src/services/widgetWeather.ts`: convert WeatherAPI `DayForecast` records into immutable widget weather snapshots and SF Symbol names.
- Create `src/services/__tests__/widgetWeather.test.ts`: exact-date and weather-symbol regression coverage.
- Modify `src/features/planner/types.ts`: define and attach `DailyWeatherSnapshot`.
- Modify `src/features/chat/GeminiChatScreen.tsx`: fetch structured forecast data and attach the matching date to each generated outfit.
- Modify `ios/GlookDailyFitWidget/GlookDailyFitWidget.swift`: decode weather, show the logo/weather header, and render four larger item thumbnails.
- Create `ios/GlookDailyFitWidget/Assets.xcassets/GlookWordmark.imageset/*`: widget-owned copy of the existing Glook wordmark.
- Modify `ios/Glook.xcodeproj/project.pbxproj`: include the widget asset catalog in the extension target resources.

### Task 1: Structured Weather Snapshot

**Files:**
- Create: `src/services/widgetWeather.ts`
- Create: `src/services/__tests__/widgetWeather.test.ts`
- Modify: `src/features/planner/types.ts`

- [ ] **Step 1: Write failing weather conversion tests**

Test exact date lookup, temperature preservation, and mappings for sun, rain, cold, snow, cloud, wind, storm, fog, and fallback conditions:

```ts
expect(buildDailyWeatherSnapshot(forecast, '2026-06-28')).toMatchObject({
  condition: 'Light rain',
  temperatureC: 18,
  temperatureF: 64,
  symbolName: 'cloud.rain.fill',
});
expect(weatherSymbolName('Sunny')).toBe('sun.max.fill');
expect(weatherSymbolName('Blizzard')).toBe('snowflake');
```

- [ ] **Step 2: Run the test and confirm RED**

Run:

```bash
npm test -- --runInBand --forceExit src/services/__tests__/widgetWeather.test.ts
```

Expected: FAIL because `widgetWeather` does not exist.

- [ ] **Step 3: Add the snapshot type and converter**

Add to `src/features/planner/types.ts`:

```ts
export interface DailyWeatherSnapshot {
  date: string;
  condition: string;
  temperatureC: number;
  temperatureF: number;
  tempHighC: number;
  tempLowC: number;
  tempHighF: number;
  tempLowF: number;
  chanceOfRain: number;
  iconUrl?: string;
  symbolName: string;
  fetchedAt: number;
}
```

Add `weather?: DailyWeatherSnapshot` to `PlannedOutfit`. Implement `weatherSymbolName(condition)` and `buildDailyWeatherSnapshot(forecast, dateKey)` in `widgetWeather.ts`. Use the daily midpoint `(high + low) / 2`, rounded, because the existing API response contains daily high/low rather than a current-hour temperature.

- [ ] **Step 4: Run the weather tests and confirm GREEN**

Run the Step 2 command. Expected: PASS.

### Task 2: Exact-Date Planner Weather

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx`
- Modify: `src/services/__tests__/structuredWeeklyPlannerService.test.ts`

- [ ] **Step 1: Add a failing planner assertion**

Extend the planner fixture to assert that an exact-date weather snapshot survives generation and is attached to the corresponding `PlannedOutfit`, not copied to every date.

- [ ] **Step 2: Run the planner test and confirm RED**

```bash
npm test -- --runInBand --forceExit src/services/__tests__/structuredWeeklyPlannerService.test.ts
```

Expected: FAIL because generated outfits do not yet contain structured weather.

- [ ] **Step 3: Fetch and attach structured forecast data**

In `generateStructuredWeeklyPlan`, replace the summary-only request with `weatherService.getWeeklyForecast()`. Build the existing `weatherByDate` prompt strings from each matching `DayForecast`, then attach `buildDailyWeatherSnapshot(forecast, day.date)` to every generated day before constructing `weeklyPlanData`:

```ts
const weatherByDate = forecast
  ? Object.fromEntries(forecast.days.map(day => [
      day.date,
      `${day.tempHighF} F/${day.tempLowF} F ${day.condition} (${day.chanceOfRain}% rain)`,
    ]))
  : undefined;

for (const day of plan.days) {
  day.outfit.weather = buildDailyWeatherSnapshot(forecast, day.date) ?? undefined;
}
```

Do not let Gemini rewrite the structured snapshot. Keep `weatherNote` only as legacy display text.

- [ ] **Step 4: Run planner and weather tests**

```bash
npm test -- --runInBand --forceExit src/services/__tests__/structuredWeeklyPlannerService.test.ts src/services/__tests__/widgetWeather.test.ts
```

Expected: PASS.

### Task 3: Widget Wordmark Asset

**Files:**
- Create: `ios/GlookDailyFitWidget/Assets.xcassets/Contents.json`
- Create: `ios/GlookDailyFitWidget/Assets.xcassets/GlookWordmark.imageset/Contents.json`
- Create: `ios/GlookDailyFitWidget/Assets.xcassets/GlookWordmark.imageset/glook-lettering.png`
- Modify: `ios/Glook.xcodeproj/project.pbxproj`

- [ ] **Step 1: Copy the existing approved wordmark**

Reuse `assets/glook-lettering.png`; do not generate a replacement. Configure the image set as universal 1x with preserved rendering mode.

- [ ] **Step 2: Add the asset catalog to the widget target**

Add the asset catalog file reference and `PBXBuildFile` entry to the `GlookDailyFitWidgetExtension` resources phase only. Do not add duplicate resources to the main app target.

- [ ] **Step 3: Verify project resource references**

```bash
rg -n "Assets.xcassets.*GlookDailyFitWidget|GlookWordmark" ios/Glook.xcodeproj/project.pbxproj ios/GlookDailyFitWidget/Assets.xcassets
```

Expected: one widget resource-phase entry and one wordmark image set.

### Task 4: Weather Header And 2x2 Item Grid

**Files:**
- Modify: `ios/GlookDailyFitWidget/GlookDailyFitWidget.swift`

- [ ] **Step 1: Extend widget decoding**

Add a `WidgetWeather` `Decodable` model matching `DailyWeatherSnapshot`, add `weather` to `WidgetOutfit`, and carry it on `DailyFitEntry`. Legacy responses decode with `weather == nil`.

- [ ] **Step 2: Update image preparation**

Change `downloadItemImages` from `items.prefix(3)` to `items.prefix(4)`. Preserve 256-pixel item downsampling and 1024-pixel result downsampling.

- [ ] **Step 3: Build the compact ready composition**

Use this hierarchy:

```swift
ZStack(alignment: .topLeading) {
  HStack(spacing: 0) {
    fullBodyTryOn
    VStack(alignment: .leading, spacing: 5) {
      HStack {
        Image("GlookWordmark").resizable().scaledToFit()
        Spacer()
        weatherLabel
      }
      Text(entry.outfitName).lineLimit(1)
      itemGrid
    }
  }
  Image(systemName: "checkmark.circle.fill")
}
```

Render the four item images in two fixed columns with stable 40x40 cells. The weather label uses `Image(systemName: weather.symbolName)` plus `condition` and the rounded Celsius temperature. Hide the label when weather is absent.

- [ ] **Step 4: Add accessibility labels**

The checkmark label is `Outfit ready`; weather reads condition and temperature; the wordmark is decorative.

### Task 5: Verification

**Files:**
- Test: `src/services/__tests__/widgetWeather.test.ts`
- Test: existing planner and widget tests

- [ ] **Step 1: Run focused tests**

```bash
npm test -- --runInBand --forceExit src/services/__tests__/widgetWeather.test.ts src/services/__tests__/structuredWeeklyPlannerService.test.ts src/services/__tests__/plannedOutfitService.test.ts
```

Expected: all tests pass.

- [ ] **Step 2: Run the full Jest suite**

```bash
npm test -- --runInBand --forceExit
```

Expected: all suites pass.

- [ ] **Step 3: Check the edited files**

```bash
git diff --check -- src/features/planner/types.ts src/features/chat/GeminiChatScreen.tsx src/services/widgetWeather.ts src/services/__tests__/widgetWeather.test.ts ios/GlookDailyFitWidget ios/Glook.xcodeproj/project.pbxproj
```

Expected: no whitespace errors.

- [ ] **Step 4: Build and install the native widget without MCP**

```bash
npx expo run:ios --device "Expo iPhone"
```

Expected: the Glook app and widget extension build and install successfully.

- [ ] **Step 5: Manually verify the existing ready result**

Open Glook briefly, return Home, and confirm: full-body image is uncropped, checkmark is top-left, the actual wordmark is visible, weather shows icon/condition/temperature, and up to four worn items appear in a 2x2 grid. Reuse the existing ready result; do not create another try-on.
