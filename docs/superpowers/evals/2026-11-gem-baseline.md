# Gem evaluation baseline

## Phase 1: current weekly planner (2026-11-11)

- Planner: `StructuredWeeklyPlannerService` as the app calls it (`gemini-2.5-flash`, thinking budget 0, `visualReviewLimit: 0`, no preserved days, no taste profile).
- Code: branch `feat/gem-phase1-eval-set` at `8cd91de`.
- Run: `STYLIST_EVAL_LIVE=1 CI=true npx jest src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts --runInBand --forceExit`, 12 model calls, one run (model output varies between runs).
- Graded by `src/features/stylist/audit/auditOutfit.ts` against the hand-labelled truth in `src/features/stylist/__evals__/fixtures/wardrobes.ts`.

**Result: 47 hard-rule violations. Phase 3 target: 0.**

How to read it:
- The current planner never leaves a day empty: every scenario reports 7 planned days and 0 gaps, even the sparse wardrobes. Where the wardrobe could not dress a day, it sent a wrong or incomplete outfit (composition, warmth) instead of an honest gap.
- `gender: 5` all come from `m-untagged`: women's garments without a gender tag reach a man's plan.
- `warmth_band: 18` is consistent with the planner never seeing the temperature as a number (the app's weather text is in °F and the guide parses °C).
- The warmth rule gives no credit for layering (a light blouse under a cardigan on a 40°F day counts as a violation). That is the spec as written.

| Scenario | Violations | Planned days | Gap days |
|---|---|---|---|
| f-office-cold | 2 | 7 | 0 |
| f-office-hot | 5 | 7 | 0 |
| f-wedding-date | 3 | 7 | 0 |
| f-modest-comfort | 3 | 7 | 0 |
| f-beach-trip | 6 | 7 | 0 |
| f-sparse | 3 | 7 | 0 |
| m-office-pro | 4 | 7 | 0 |
| m-casual-rain | 0 | 7 | 0 |
| m-formal-event | 3 | 7 | 0 |
| m-sparse-cold | 11 | 7 | 0 |
| m-untagged | 7 | 7 | 0 |
| f-large-no-weather | 0 | 7 | 0 |

Total violations: 47

By rule:
- warmth_band: 18
- formality_band: 15
- composition: 5
- gender: 5
- rotation: 2
- modesty: 1
- formality_spread: 1

Details:
- f-office-cold 2026-11-17 warmth_band: White Silk Blouse warmth 2 outside 3-5
- f-office-cold 2026-11-20 warmth_band: Black Pleated Midi Skirt warmth 2 outside 3-5
- f-office-hot 2026-11-16 warmth_band: Black Tailored Trousers warmth 3 outside 1-2
- f-office-hot 2026-11-19 warmth_band: Light Blue Oxford Shirt warmth 3 outside 1-2
- f-office-hot 2026-11-20 warmth_band: Navy Wrap Blouse warmth 3 outside 1-2
- f-office-hot 2026-11-20 warmth_band: Black Tailored Trousers warmth 3 outside 1-2
- f-office-hot 2026-11-21 warmth_band: Medium Wash Straight-Leg Jeans warmth 3 outside 1-2
- f-wedding-date 2026-11-16 formality_band: Black Tailored Trousers formality 4 outside 2-3
- f-wedding-date 2026-11-16 formality_band: Black Pointed Pumps formality 4 outside 2-3
- f-wedding-date 2026-11-17 formality_band: White Silk Blouse formality 4 outside 2-3
- f-modest-comfort 2026-11-18 modesty: Pink Cropped Knit Top has low coverage
- f-modest-comfort 2026-11-19 formality_band: Black Pointed Pumps formality 4 outside 2-3
- f-modest-comfort 2026-11-20 formality_band: Navy Sheath Dress formality 4 outside 2-3
- f-beach-trip 2026-11-16 warmth_band: Medium Wash Straight-Leg Jeans warmth 3 outside 1-2
- f-beach-trip 2026-11-18 formality_band: White Silk Blouse formality 4 outside 2-3
- f-beach-trip 2026-11-20 formality_band: Black Tailored Trousers formality 4 outside 2-3
- f-beach-trip 2026-11-20 formality_band: Black Pointed Pumps formality 4 outside 2-3
- f-beach-trip 2026-11-20 warmth_band: Navy Wrap Blouse warmth 3 outside 1-2
- f-beach-trip 2026-11-20 warmth_band: Black Tailored Trousers warmth 3 outside 1-2
- f-sparse 2026-11-20 composition: core is 0 top(s), 1 bottom(s), 0 dress(es), 0 set(s)
- f-sparse 2026-11-22 composition: core is 1 top(s), 0 bottom(s), 0 dress(es), 0 set(s)
- f-sparse 2026-11-21 rotation: identical core outfit repeated
- m-office-pro 2026-11-20 formality_band: Burgundy Quarter-Zip Sweater formality 3 outside 4-5
- m-office-pro 2026-11-20 formality_band: Navy Chinos formality 3 outside 4-5
- m-office-pro 2026-11-20 formality_band: Brown Suede Loafers formality 3 outside 4-5
- m-office-pro 2026-11-18 rotation: identical core outfit repeated
- m-formal-event 2026-11-19 formality_band: Light Blue Dress Shirt formality 4 outside 2-3
- m-formal-event 2026-11-22 formality_band: Black Tailored Trousers formality 4 outside 2-3
- m-formal-event 2026-11-22 formality_spread: formality spread 2
- m-sparse-cold 2026-11-16 warmth_band: White Crew-Neck Tee warmth 2 outside 4-5
- m-sparse-cold 2026-11-16 warmth_band: Dark Wash Straight Jeans warmth 3 outside 4-5
- m-sparse-cold 2026-11-17 warmth_band: Khaki Slim Chinos warmth 3 outside 4-5
- m-sparse-cold 2026-11-18 warmth_band: Light Blue Oxford Shirt warmth 3 outside 4-5
- m-sparse-cold 2026-11-18 warmth_band: Dark Wash Straight Jeans warmth 3 outside 4-5
- m-sparse-cold 2026-11-19 warmth_band: White Crew-Neck Tee warmth 2 outside 4-5
- m-sparse-cold 2026-11-19 warmth_band: Khaki Slim Chinos warmth 3 outside 4-5
- m-sparse-cold 2026-11-20 composition: core is 1 top(s), 0 bottom(s), 0 dress(es), 0 set(s)
- m-sparse-cold 2026-11-21 composition: core is 1 top(s), 0 bottom(s), 0 dress(es), 0 set(s)
- m-sparse-cold 2026-11-21 warmth_band: Light Blue Oxford Shirt warmth 3 outside 4-5
- m-sparse-cold 2026-11-22 composition: core is 0 top(s), 0 bottom(s), 0 dress(es), 0 set(s)
- m-untagged 2026-11-17 gender: Cream Ruffled Blouse is made for female
- m-untagged 2026-11-19 gender: Black Pleated Midi Skirt is made for female
- m-untagged 2026-11-19 gender: Black Block Heels is made for female
- m-untagged 2026-11-19 formality_band: Black Block Heels formality 4 outside 3-3
- m-untagged 2026-11-20 gender: Pink Floral Wrap Dress is made for female
- m-untagged 2026-11-20 gender: Nude Pointed Pumps is made for female
- m-untagged 2026-11-20 formality_band: Nude Pointed Pumps formality 4 outside 3-3


## Phase 3 engine (deterministic, heuristic attributes) (2026-11-11)

- Planner: `planWeek` in `src/features/stylist/engine/planWeek.ts`, no model chooser (`generate` omitted), empty prefs, no preserved days.
- Attributes: heuristic only (no vision `categorization.stylist` on the fixture items), so the engine sees what an untagged wardrobe looks like.
- Run: `CI=true npx jest src/features/stylist/__tests__/planWeek.eval.test.ts --runInBand --forceExit` (deterministic; no model calls).
- Same auditor and truth labels as Phase 1. With the truth attributes fed in as model attributes the engine scores 0 violations on all 12 scenarios (the gate).

**Result: 5 hard-rule violations (Phase 1 baseline: 47).** All 5 are `warmth_band`: the heuristic guesses a warmer level than the truth for a skirt, a cropped knit and a sleeveless shell. The engine leaves honest gaps instead of sending incomplete outfits (`m-sparse-cold` has no warm-enough pieces, so all 7 days are gaps).

| Scenario | Violations | Planned days | Gap days |
|---|---|---|---|
| f-office-cold | 3 | 7 | 0 |
| f-office-hot | 0 | 4 | 3 |
| f-wedding-date | 2 | 7 | 0 |
| f-modest-comfort | 0 | 7 | 0 |
| f-beach-trip | 0 | 5 | 2 |
| f-sparse | 0 | 5 | 2 |
| m-office-pro | 0 | 7 | 0 |
| m-casual-rain | 0 | 7 | 0 |
| m-formal-event | 0 | 7 | 0 |
| m-sparse-cold | 0 | 0 | 7 |
| m-untagged | 0 | 6 | 1 |
| f-large-no-weather | 0 | 7 | 0 |

Total violations: 5

By rule:
- warmth_band: 5

Details:
- f-office-cold 2026-11-16 warmth_band: Black Pleated Midi Skirt warmth 2 outside 3-5
- f-office-cold 2026-11-18 warmth_band: Black Pleated Midi Skirt warmth 2 outside 3-5
- f-office-cold 2026-11-22 warmth_band: Pink Cropped Knit Top warmth 2 outside 3-5
- f-wedding-date 2026-11-17 warmth_band: Ivory Sleeveless Shell Top warmth 1 outside 2-4
- f-wedding-date 2026-11-18 warmth_band: Ivory Sleeveless Shell Top warmth 1 outside 2-4

## Phase 3: engine with the live model chooser (2026-11-12)

- Planner: `StructuredWeeklyPlannerService.plan` with a proxy-backed chooser using the production settings (gemini-2.5-flash, thinking budget 1024, 3000 output tokens, 18 s timeout).
- Code: branch `feat/gem-phase3-planner-engine` at `0d60a6a`.
- Run: `STYLIST_EVAL_LIVE=1 CI=true npx jest src/features/stylist/__evals__/enginePlanner.live.test.ts --runInBand --forceExit`. One run; model choices vary between runs.
- Attributes: the fixture items carry no model `stylist` values, so the engine used the rule-based heuristics, the same as the deterministic heuristic run above.

**Result: 5 hard-rule violations, down from 47. The model chooser added none.** All 5 are `warmth_band` and come from heuristic warmth estimates on three light pieces, not from the model. With accurate attributes the gate is 0.

| Scenario | Violations | Planned days | Gap days |
|---|---|---|---|
| f-office-cold | 3 | 7 | 0 |
| f-office-hot | 0 | 4 | 3 |
| f-wedding-date | 2 | 7 | 0 |
| f-modest-comfort | 0 | 7 | 0 |
| f-beach-trip | 0 | 5 | 2 |
| f-sparse | 0 | 5 | 2 |
| m-office-pro | 0 | 7 | 0 |
| m-casual-rain | 0 | 7 | 0 |
| m-formal-event | 0 | 7 | 0 |
| m-sparse-cold | 0 | 0 | 7 |
| m-untagged | 0 | 6 | 1 |
| f-large-no-weather | 0 | 7 | 0 |

Total violations: 5

By rule:
- warmth_band: 5

Details:
- f-office-cold 2026-11-16 warmth_band: Black Pleated Midi Skirt warmth 2 outside 3-5
- f-office-cold 2026-11-18 warmth_band: Black Pleated Midi Skirt warmth 2 outside 3-5
- f-office-cold 2026-11-20 warmth_band: Navy Sheath Dress warmth 2 outside 3-5
- f-wedding-date 2026-11-17 warmth_band: Ivory Sleeveless Shell Top warmth 1 outside 2-4
- f-wedding-date 2026-11-18 warmth_band: Ivory Sleeveless Shell Top warmth 1 outside 2-4

Model calls: 11, failed: 0, latency ms median 5721, max 7088. Planned days with a model-written name: 43/69.
