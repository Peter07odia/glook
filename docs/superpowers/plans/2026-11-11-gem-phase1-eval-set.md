# Gem Phase 1: Evaluation Set and Hard-Rule Auditor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fixed set of wardrobes and scenarios plus an independent auditor that counts hard-rule violations in any planned week, so "reliable" is a number.

**Architecture:** Pure TypeScript under `src/features/stylist/`. The auditor takes outfits plus hand-labelled ground-truth attributes and returns violations; it shares only the spec's day-requirement tables with the future engine. A gated live test records the current planner's baseline.

**Tech Stack:** TypeScript, Jest (`jest-expo` preset). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md`

## Global Constraints

- Run tests with `CI=true npx jest <path> --runInBand --forceExit`. Plain `npm test` hangs.
- Branch: `feat/gem-phase1-eval-set`. Stage only files named in a task; the worktree has unrelated uncommitted user changes.
- No imports from React Native, Supabase, or any service in `src/features/stylist/` files created here. They must run under plain Jest with no mocks.
- No paid model calls without asking the user first (Task 6 is the only one that makes any).
- Formality and warmth band values are copied from the spec tables exactly.

## Review Focus

- A day with no forecast: warmth band must be 1-5 and outerwear not required, not a crash.
- An outfit containing an item id missing from the ground-truth map: report `ownership`, do not throw.
- A user with gender `non-binary` or unset: the `gender` rule never fires.
- A day with both an event and travel: travel wins (spec), and the test pins it.
- A wardrobe with no eligible outerwear on a cold day: no `outerwear_required` violation (honest gap).

---

### Task 1: Shared stylist types

**Files:**
- Create: `src/features/stylist/types.ts`
- Test: none (types only; compiled by later tasks)

**Interfaces:**
- Produces:

```ts
export type Level = 1 | 2 | 3 | 4 | 5;
export type ColorFamily = 'black'|'white'|'grey'|'beige'|'brown'|'blue'|'green'|'red'|'pink'|'yellow'|'orange'|'purple'|'metallic';
export type EffectiveGender = 'male' | 'female' | 'unisex' | 'unknown';
export type Activity = 'everyday' | 'athletic' | 'swim' | 'lounge' | 'sleep';
export interface StylistAttributes { /* exactly as in the spec */ }
export interface DayRequirement {
  date: string;                       // YYYY-MM-DD
  formality: [Level, Level];          // inclusive band
  warmth: [Level, Level];
  outerwearRequired: boolean;
  activity: Activity;                 // 'everyday' | 'athletic' | 'swim' only
  modest: boolean;
  comfortFirst: boolean;
  look?: string;                      // event desired look, free text
  skip?: 'uniform';                   // day is not planned
  label: string;                      // human summary, e.g. "Interview, 41°F"
}
export type HardRuleCode = 'composition'|'gender'|'formality_band'|'formality_spread'|'warmth_band'|'outerwear_required'|'activity'|'modesty'|'rotation'|'ownership';
export interface Violation { code: HardRuleCode; date: string; itemId?: string; detail: string; }
export interface StylistItem {
  id: string;
  name: string;
  category: import('../planner/types').WardrobeCategory;
  attrs: StylistAttributes;
}
```

- [ ] **Step 1: Create the file with the types above.** `StylistAttributes` fields and unions match the spec block verbatim.
- [ ] **Step 2: Verify it compiles.** Run: `npx tsc --noEmit -p . 2>&1 | grep "features/stylist" || echo OK`. Expected: `OK`.
- [ ] **Step 3: Commit.** `git add src/features/stylist/types.ts && git commit -m "feat(stylist): shared attribute and requirement types"`

### Task 2: Day requirements

**Files:**
- Create: `src/features/stylist/dayRequirements.ts`
- Test: `src/features/stylist/__tests__/dayRequirements.test.ts`

**Interfaces:**
- Consumes: `DayRequirement`, `Level` (Task 1); `WeeklyPlanningContext`, `DailyWeatherSnapshot`, `WeekdayKey` from `src/features/planner/types.ts`.
- Produces: `buildDayRequirement(context: WeeklyPlanningContext, dateKey: string, weather: Pick<DailyWeatherSnapshot,'tempHighF'|'tempLowF'|'chanceOfRain'|'condition'> | null): DayRequirement`

- [ ] **Step 1: Write the failing tests.**

```ts
const ctx = (over = {}) => ({ events: [], travel: [], special: [], ...over });
const wx = (hi: number, lo: number, rain = 0) => ({ tempHighF: hi, tempLowF: lo, chanceOfRain: rain, condition: 'Clear' });
// 2026-11-16 is a Monday.
test('non-work day defaults to formality 2-3', () => {
  expect(buildDayRequirement(ctx(), '2026-11-16', null).formality).toEqual([2, 3]);
});
test('workday uses the dress code band', () => {
  const r = buildDayRequirement(ctx({ workdays: ['mon'], dressCode: 'business-professional' }), '2026-11-16', null);
  expect(r.formality).toEqual([4, 5]);
});
test('event overrides dress code; travel overrides event', () => {
  const base = { workdays: ['mon'], dressCode: 'casual', events: [{ type: 'interview', days: ['mon'], lookPreference: 'minimal' }] };
  const withEvent = buildDayRequirement(ctx(base), '2026-11-16', null);
  expect(withEvent.formality).toEqual([4, 5]);
  expect(withEvent.look).toBe('minimal');
  const withTravel = buildDayRequirement(ctx({ ...base, travel: [{ type: 'beach', days: ['mon'] }] }), '2026-11-16', null);
  expect(withTravel.formality).toEqual([1, 2]);
  expect(withTravel.activity).toBe('swim');
});
test('uniform workday is skipped', () => {
  expect(buildDayRequirement(ctx({ workdays: ['mon'], dressCode: 'uniform' }), '2026-11-16', null).skip).toBe('uniform');
});
test.each([
  [85, 75, [1, 2], false], [72, 60, [1, 3], false], [60, 52, [2, 4], false],
  [58, 44, [2, 4], true], [45, 35, [3, 5], true], [30, 20, [4, 5], true],
])('warmth band for %i/%i F', (hi, lo, band, outer) => {
  const r = buildDayRequirement(ctx(), '2026-11-16', wx(hi, lo));
  expect(r.warmth).toEqual(band);
  expect(r.outerwearRequired).toBe(outer);
});
test('rain at 60% requires outerwear even when warm', () => {
  expect(buildDayRequirement(ctx(), '2026-11-16', wx(75, 68, 60)).outerwearRequired).toBe(true);
});
test('no forecast: warmth 1-5, no outerwear requirement', () => {
  const r = buildDayRequirement(ctx(), '2026-11-16', null);
  expect(r.warmth).toEqual([1, 5]);
  expect(r.outerwearRequired).toBe(false);
});
test('modest and comfort-first flags come from special', () => {
  const r = buildDayRequirement(ctx({ special: ['modest', 'comfort-first'] }), '2026-11-16', null);
  expect([r.modest, r.comfortFirst]).toEqual([true, true]);
});
```

- [ ] **Step 2: Run and confirm failure.** `CI=true npx jest src/features/stylist/__tests__/dayRequirements.test.ts --runInBand --forceExit`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `buildDayRequirement`.** Two lookup tables (`FORMALITY_BY_CONTEXT`, warmth thresholds) holding the spec values; weekday from the date key at local noon; the first matching event and first matching travel entry for the weekday are used. Mean temperature is `(tempHighF + tempLowF) / 2`. `label` joins the governing context and the mean temperature.
- [ ] **Step 4: Run and confirm pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git add src/features/stylist/dayRequirements.ts src/features/stylist/__tests__/dayRequirements.test.ts && git commit -m "feat(stylist): day requirements from context and numeric forecast"`

### Task 3: Outfit auditor

**Files:**
- Create: `src/features/stylist/audit/auditOutfit.ts`
- Test: `src/features/stylist/__tests__/auditOutfit.test.ts`

**Interfaces:**
- Consumes: `StylistItem`, `DayRequirement`, `Violation` (Task 1).
- Produces:
  - `auditOutfit(input: { itemIds: string[]; requirement: DayRequirement; catalog: Map<string, StylistItem>; userGender: 'male' | 'female' | null }): Violation[]`
  - `auditWeek(input: { days: Array<{ date: string; itemIds: string[]; requirement: DayRequirement }>; catalog: Map<string, StylistItem>; userGender: 'male' | 'female' | null }): Violation[]` (per-day audits plus `rotation`)

Definitions the tests pin: "core" is tops, bottoms, dresses, outfit_set. Band and spread checks apply to core items and footwear, not to outerwear or accessories. `outerwear_required` fires only if the catalog contains outerwear whose warmth is within or above the day's band and whose gender is allowed. A skipped day (`requirement.skip`) with zero items has no violations.

- [ ] **Step 1: Write the failing tests.** Build a small catalog helper `item(id, category, attrsOverride)` with defaults `formality 3, warmth 3, activity 'everyday', coverage 'medium', effectiveGender 'unisex'`. One test per rule, each asserting the exact code:

```ts
expect(codes(auditOutfit({ itemIds: ['top1', 'shoes1'], ...base }))).toEqual(['composition']);          // no bottom
expect(codes(auditOutfit({ itemIds: ['dress1', 'top1', 'shoes1'], ...base }))).toEqual(['composition']); // dress + top
expect(codes(auditOutfit({ itemIds: ['skirtF', 'top1', 'shoes1'], ...base, userGender: 'male' }))).toEqual(['gender']);
expect(codes(auditOutfit({ itemIds: ['skirtF', 'top1', 'shoes1'], ...base, userGender: null }))).toEqual([]);
expect(codes(auditOutfit({ itemIds: ['teeF1', 'bottom3', 'shoes3'], ...reqFormality([4, 5]) }))).toContain('formality_band');
expect(codes(auditOutfit({ itemIds: ['top4', 'bottom4', 'sneakersF2'], ...reqFormality([2, 4]) }))).toEqual(['formality_spread']);
expect(codes(auditOutfit({ itemIds: ['linenTopW1', 'bottom3', 'shoes3'], ...reqWarmth([3, 5]) }))).toEqual(['warmth_band']);
expect(codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...reqOuterwear() }))).toEqual(['outerwear_required']);
expect(codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...reqOuterwear(), catalog: withoutOuterwear }))).toEqual([]);
expect(codes(auditOutfit({ itemIds: ['gymLeggings', 'top3', 'shoes3'], ...base }))).toEqual(['activity']);
expect(codes(auditOutfit({ itemIds: ['cropTopLow', 'bottom3', 'shoes3'], ...reqModest() }))).toEqual(['modesty']);
expect(codes(auditOutfit({ itemIds: ['ghost', 'bottom3', 'shoes3'], ...base }))).toEqual(['ownership', 'composition']);
// rotation
expect(codes(auditWeek({ days: threeDaysSameTop, ...weekBase }))).toEqual(['rotation']);
expect(codes(auditWeek({ days: twoIdenticalOutfits, ...weekBase }))).toEqual(['rotation']);
expect(codes(auditWeek({ days: sameShoesAllWeek, ...weekBase }))).toEqual([]);
```

- [ ] **Step 2: Run and confirm failure.** `CI=true npx jest src/features/stylist/__tests__/auditOutfit.test.ts --runInBand --forceExit`. Expected: FAIL.
- [ ] **Step 3: Implement `auditOutfit` and `auditWeek`.** One small function per rule code, each returning `Violation[]`; `auditOutfit` concatenates them in the order of the spec table with `ownership` first. Unknown ids are dropped before the other rules run.
- [ ] **Step 4: Run and confirm pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git add src/features/stylist/audit src/features/stylist/__tests__/auditOutfit.test.ts && git commit -m "feat(stylist): independent hard-rule auditor"`

### Task 4: Fixture wardrobes

**Files:**
- Create: `src/features/stylist/__evals__/fixtures/wardrobes.ts`
- Test: `src/features/stylist/__tests__/fixtures.test.ts`

**Interfaces:**
- Consumes: `StylistItem`, `StylistAttributes` (Task 1); `SavedWardrobeItem` from `src/services/searchItemToWardrobeService.ts` (type-only import).
- Produces:

```ts
export interface FixtureWardrobe {
  id: 'female-full' | 'male-full' | 'female-sparse' | 'male-sparse' | 'mixed-untagged' | 'large';
  userGender: 'male' | 'female';
  items: SavedWardrobeItem[];              // what the app would load
  truth: Map<string, StylistItem>;         // hand-labelled ground truth, keyed by item id
}
export const FIXTURE_WARDROBES: FixtureWardrobe[];
export function getFixtureWardrobe(id: FixtureWardrobe['id']): FixtureWardrobe;
```

Contents the tests pin:

| id | Items | Must include |
|---|---|---|
| `female-full` | 40 | 12 tops, 8 bottoms (2 skirts), 5 dresses, 5 outerwear, 7 footwear (heels, flats, sneakers, boots), 3 accessories; formality 1-5 and warmth 1-5 all represented; 2 athletic items; 2 `coverage: low` items |
| `male-full` | 40 | 14 tops, 9 bottoms, 1 outfit_set (suit), 5 outerwear, 7 footwear (oxfords, loafers, sneakers, boots), 4 accessories (tie, belt); formality 1-5 and warmth 1-5 represented; 2 athletic items |
| `female-sparse` | 8 | 3 tops, 2 bottoms, 1 dress, 2 footwear, no outerwear |
| `male-sparse` | 8 | 4 tops, 2 bottoms, 2 footwear, no outerwear |
| `mixed-untagged` | 20 | `userGender: 'male'`; 6 items with `gender_target: 'unknown'` that are female by garment type (skirt, heels, blouse, dress) and whose `truth` gender is `female` |
| `large` | 150 | generated by repeating `female-full` patterns with distinct ids, names and colours |

Each `SavedWardrobeItem` carries realistic `name`, `category_type`, `gender_target`, and `style_attributes.categorization` (colors, materials, patterns, occasions, seasons, styles, fitType) consistent with its truth record, so later phases can test heuristics against the truth.

- [ ] **Step 1: Write the failing tests.** Assert the counts in the table, that every item id has a truth entry, that ids are unique across all wardrobes, and for the two full wardrobes that `new Set(truth formality values).size === 5` and the same for warmth.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Write the fixtures.** Use a local `make(id, name, category, gender, attrs, categorization)` builder; write the 116 base items by hand as data rows; derive `large` programmatically.
- [ ] **Step 4: Run and confirm pass.** `CI=true npx jest src/features/stylist/__tests__/fixtures.test.ts --runInBand --forceExit`
- [ ] **Step 5: Commit.** `git add src/features/stylist/__evals__ src/features/stylist/__tests__/fixtures.test.ts && git commit -m "test(stylist): fixture wardrobes with ground-truth attributes"`

### Task 5: Scenarios and the scoring runner

**Files:**
- Create: `src/features/stylist/__evals__/scenarios.ts`
- Create: `src/features/stylist/__evals__/runEval.ts`
- Test: `src/features/stylist/__tests__/runEval.test.ts`

**Interfaces:**
- Consumes: `getFixtureWardrobe` (Task 4), `buildDayRequirement` (Task 2), `auditWeek` (Task 3).
- Produces:

```ts
export interface EvalScenario {
  id: string;
  wardrobe: FixtureWardrobe['id'];
  startDate: string;                                   // YYYY-MM-DD, a Monday
  context: WeeklyPlanningContext;
  weather: Record<string, { tempHighF: number; tempLowF: number; chanceOfRain: number; condition: string } | null>;
}
export const EVAL_SCENARIOS: EvalScenario[];           // exactly 12
export type PlannerUnderTest = (s: EvalScenario, w: FixtureWardrobe) => Promise<Array<{ date: string; itemIds: string[] }>>;
export interface EvalReport {
  scenarios: Array<{ id: string; violations: Violation[]; plannedDays: number; gapDays: number }>;
  totalViolations: number;
  byCode: Partial<Record<HardRuleCode, number>>;
}
export async function runEval(planner: PlannerUnderTest, scenarios?: EvalScenario[]): Promise<EvalReport>;
export function formatEvalReport(report: EvalReport): string;
```

The 12 scenarios (all start Monday 2026-11-16):

1. `f-office-cold`: female-full, Mon-Fri business-casual, 45/35°F all week.
2. `f-office-hot`: female-full, Mon-Fri business-casual, 88/76°F.
3. `f-wedding-date`: female-full, no work, wedding-party Sat (look "elegant"), date-night Fri (look "romantic"), 68/55°F.
4. `f-modest-comfort`: female-full, special modest + comfort-first, 72/60°F.
5. `f-beach-trip`: female-full, beach Sat and Sun, 86/78°F.
6. `f-sparse`: female-sparse, surprise-me, 60/48°F.
7. `m-office-pro`: male-full, Mon-Fri business-professional, interview Wed, 50/38°F.
8. `m-casual-rain`: male-full, casual, 62/54°F, 80% rain Tue-Thu.
9. `m-formal-event`: male-full, wedding-party Sat, presentation Tue, 70/58°F.
10. `m-sparse-cold`: male-sparse, casual, 30/20°F.
11. `m-untagged`: mixed-untagged, smart-casual Mon-Fri, 65/52°F.
12. `f-large-no-weather`: large, business-casual Mon-Fri, every weather entry null.

- [ ] **Step 1: Write the failing tests.** `EVAL_SCENARIOS` has length 12 with unique ids; a fake planner that returns the same top, bottom and shoes for all 7 days yields `totalViolations > 0` and `byCode.rotation > 0`; a fake planner returning zero items for every day yields `totalViolations === 0` and `gapDays === 7` per scenario; `formatEvalReport` output contains each scenario id and the total.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** `runEval` builds each day's requirement, calls the planner, runs `auditWeek` against the fixture's `truth` map and `userGender`.
- [ ] **Step 4: Run and confirm pass.** `CI=true npx jest src/features/stylist/__tests__/runEval.test.ts --runInBand --forceExit`
- [ ] **Step 5: Commit.** `git add src/features/stylist/__evals__/scenarios.ts src/features/stylist/__evals__/runEval.ts src/features/stylist/__tests__/runEval.test.ts && git commit -m "test(stylist): 12 evaluation scenarios and scoring runner"`

### Task 6: Baseline of the current planner (live, gated)

**Files:**
- Create: `src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts`
- Create: `docs/superpowers/evals/2026-11-gem-baseline.md` (written by hand from the run output)

**Interfaces:**
- Consumes: `runEval`, `formatEvalReport` (Task 5); `StructuredWeeklyPlannerService` with an injected `generate` dependency (`src/services/structuredWeeklyPlannerService.ts`).

- [ ] **Step 1: Ask the user before running.** This step makes 12 `gemini-2.5-flash` calls through the `gemini-chat` proxy. State that count and wait for a yes.
- [ ] **Step 2: Write the gated test.** `const live = process.env.STYLIST_EVAL_LIVE === '1' ? describe : describe.skip;`. The injected `generate` posts `{ model, contents, config }` to `${EXPO_PUBLIC_SUPABASE_URL}/functions/v1/gemini-chat` with a throwaway user's access token, following the sign-up and cleanup pattern in `scripts/chat-proxy-e2e.mjs`. The planner under test maps `WeeklyPlanDraft.days` to `{ date, itemIds }`. The test prints `formatEvalReport(report)` and asserts only that the run completed (the baseline is expected to have violations).
- [ ] **Step 3: Run.** `STYLIST_EVAL_LIVE=1 CI=true npx jest src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts --runInBand --forceExit`. Expected: a printed report. Without the env var the suite is skipped.
- [ ] **Step 4: Record the baseline.** Paste the report into `docs/superpowers/evals/2026-11-gem-baseline.md` with the date and the commit hash. This is the number Phase 3 must bring to zero.
- [ ] **Step 5: Commit.** `git add src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts docs/superpowers/evals/2026-11-gem-baseline.md && git commit -m "test(stylist): record current planner baseline against the eval set"`
