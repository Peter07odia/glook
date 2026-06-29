# Medium Widget Ready Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the ready-state medium widget readable with one to four tried-on garments at actual WidgetKit dimensions.

**Architecture:** Keep the existing three-zone SwiftUI layout. Replace the fixed four-cell grid with a responsive image-first grid, move garment naming into a larger two-line summary, and simplify weather to a larger symbol plus temperature.

**Tech Stack:** SwiftUI, WidgetKit, Jest source-contract tests, Xcode simulator build.

---

### Task 1: Lock The Responsive Layout Contract

**Files:**
- Modify: `tests/widget-layout-source.test.js`

- [ ] Add assertions for `responsiveItemGrid`, item counts `1...4`, two-line summary text, image-only cards, and icon-plus-temperature weather.
- [ ] Run `npm test -- --runInBand --forceExit tests/widget-layout-source.test.js` and verify the new assertions fail against the fixed four-cell implementation.

### Task 2: Implement The Ready-State Layout

**Files:**
- Modify: `ios/GlookDailyFitWidget/GlookDailyFitWidget.swift`

- [ ] Change ready-zone proportions from `0.33/0.47/0.20` to `0.31/0.49/0.20`.
- [ ] Render one centered item, two items in one row, three items as two above and one centered below, and four items as a complete 2x2 grid.
- [ ] Remove `emptyItemCard` from ready-state rendering.
- [ ] Use image-first cards approximately 46 points high with 38-point garment images.
- [ ] Increase the outfit summary to 10.5 points, allow two lines, and derive concise garment descriptions instead of full retail product titles.
- [ ] Render weather as a 12-point symbol plus 12-point temperature in a 30-point pill.
- [ ] Run the focused Jest test and verify it passes.

### Task 3: Verify On The Simulator

**Files:**
- Verify: `ios/Glook.xcodeproj`

- [ ] Build `GlookDailyFitWidget` with `xcodebuild -quiet -project ios/Glook.xcodeproj -target GlookDailyFitWidget -configuration Debug -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO build`.
- [ ] Reinstall with `npx expo run:ios --device 61986465-D349-4B8F-AFF7-B1AD5A4E980B --no-bundler`.
- [ ] Capture the existing ready job on the simulator home screen and confirm the three-item layout has no filler card, no clipped labels, a readable summary, and a larger weather display.
- [ ] Run the focused widget/service test set and `git diff --check`.
