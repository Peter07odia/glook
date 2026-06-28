# Daily Widget Ready Layout Design

## Goal

Improve the medium iOS widget's ready state so the generated outfit is readable, the worn items are visible, Glook branding is present, and weather reflects structured WeatherAPI forecast data rather than model-written prose.

## Ready Layout

- Keep the medium WidgetKit family.
- Show a small green checkmark at the widget's top-left with no `Ready` text pill.
- Fit the complete generated try-on image on the left without cropping.
- Use the right side for a larger 2x2 grid of up to four worn-item thumbnails.
- Place the actual Glook wordmark in the right-side header without competing with the outfit image.
- Show the outfit name in compact type only when space remains after the logo, weather, and item grid.

## Weather Data

- Use the existing WeatherAPI forecast as the source of truth.
- Save a structured daily weather snapshot with the approved outfit: condition, high and low temperature in Celsius and Fahrenheit, rain probability, icon URL, and forecast fetch time.
- Map the forecast to the outfit date before saving; Gemini does not create or rewrite these values.
- The widget displays an SF Symbol, condition label, and temperature, for example `Sunny - 18 C`.
- Support sunny, partly cloudy, cloudy, rainy, stormy, snowy, cold, hot, foggy, and windy mappings, with a neutral fallback.
- Existing outfits without structured weather continue to render without a weather badge.

## Data Flow

1. The planner fetches the seven-day forecast from `weatherService.getWeeklyForecast()`.
2. Each generated day receives the matching structured forecast by exact date.
3. `plannedOutfitService` stores it inside the existing JSONB outfit snapshot; no table migration is required.
4. `widget-daily-look` returns the snapshot unchanged.
5. WidgetKit decodes the structured weather, chooses the matching SF Symbol, and renders the ready layout.

## Rendering And Safety

- Continue downsampling result and item images before placing them in the timeline entry.
- Use fixed thumbnail dimensions so the 2x2 grid cannot shift the widget layout.
- Display only items included in the approved outfit; accessories may appear in the grid even though they remain excluded from try-on generation.
- Missing or invalid item images leave an empty grid position rather than failing the widget.
- Weather or logo failures must not prevent the generated try-on image from rendering.

## Verification

- Unit-test exact-date forecast mapping and weather-symbol classification.
- Verify legacy snapshots without structured weather still decode.
- Build the app and widget extension.
- Confirm the medium widget shows the full-body image, checkmark, Glook wordmark, weather condition and temperature, and up to four item thumbnails without clipping.
