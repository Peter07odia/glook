# Gem Phase 3: Planner Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The weekly planner produces weeks with zero hard-rule violations on the evaluation set, explains each day, repairs conflicts instead of leaving holes, and learns what was actually worn.

**Architecture:** A deterministic engine in `src/features/stylist/engine/` filters and scores outfits in code, assigns the week under rotation limits, then one model call chooses among pre-validated candidates and writes the rationale. `StructuredWeeklyPlannerService` keeps its public shape and delegates to the engine. Wear status is stored on `planned_outfits`.

**Tech Stack:** TypeScript, React Native, Zustand, Supabase (one migration), Gemini through `gemini-chat`, Jest.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (sections "Hard rules", "Day requirements", "Planner engine", "Wear tracking")

**Depends on:** Phase 1 (types, `buildDayRequirement`, auditor, eval set), Phase 2 (`resolveStylistAttributes`, `toStylistItem`).

## Global Constraints

- Tests: `CI=true npx jest <path> --runInBand --forceExit`.
- Branch: `feat/gem-phase3-planner-engine`. Stage only files named in a task.
- Engine files import nothing from React Native, Supabase or services; the model call is injected.
- The model never selects from the raw wardrobe. It only picks an index among candidates the engine already validated.
- Rotation: tops, bottoms, dresses and sets at most twice per week; no identical core outfit twice; footwear, outerwear and accessories may repeat.
- Apply the migration only after the user confirms. Do not run `supabase migration repair`.
- No paid live model tests without asking the user first.
- User-facing copy, exactly: wear prompt `Did you wear this?` with buttons `Wore it`, `Wore something else`, `Skipped`; regenerate button `Try another look`; uniform day label `Uniform day`.

## Review Focus

- A wardrobe with one bottom and five workdays: the week has honest gaps with a stated reason after two uses, not a third use and not an empty reason.
- Preserved (already saved) days count toward rotation, so new days do not reuse their tops a third time.
- The model returns an out-of-range index, a missing day, or invalid JSON: the engine's own pick stands and the plan still returns.
- An empty wardrobe or one with only accessories: every day is an honest gap, no throw.
- Regenerating a single day never returns the outfit it is replacing and never breaks rotation against the other six days.

---

### Task 1: Engine item model and hard-rule check

**Files:**
- Create: `src/features/stylist/engine/engineItem.ts`
- Create: `src/features/stylist/engine/hardRules.ts`
- Test: `src/features/stylist/__tests__/hardRules.test.ts`

**Interfaces:**
- Consumes: `StylistItem`, `DayRequirement`, `HardRuleCode` (Phase 1); `toStylistItem` (Phase 2).
- Produces:

```ts
export interface EngineItem extends StylistItem {
  styles: string[];           // ontology style ids from categorization.styles
  brand?: string;
  image?: string;             // flat_lay_url || image_url
  isBag: boolean;
  isHeel: boolean;            // name matches heel, pump, stiletto, wedge
}
export function toEngineItems(items: SavedWardrobeItem[], userGender: 'male' | 'female' | null): EngineItem[]; // gender-filtered
export interface Outfit { core: EngineItem[]; footwear: EngineItem | null; outerwear?: EngineItem; accessories: EngineItem[] }
export function violatedRules(outfit: Outfit, req: DayRequirement, ctx: { eligibleOuterwearExists: boolean }): HardRuleCode[];
export function eligibleOuterwear(items: EngineItem[], req: DayRequirement): EngineItem[]; // warmth >= band minimum, formality within band +/- 1
```

- [ ] **Step 1: Write the failing tests.** Mirror the Phase 1 auditor cases for `composition`, `formality_band`, `formality_spread`, `warmth_band`, `activity`, `modesty`, `outerwear_required`, each asserting the exact code; `toEngineItems` drops opposite-gender items for a male user and keeps all for `null`; `eligibleOuterwear` excludes a linen blazer (warmth 2) on a 3-5 day.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** Do not import from `src/features/stylist/audit/`; the auditor must stay an independent check.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 2: Soft scoring

**Files:**
- Create: `src/features/stylist/engine/scoring.ts`
- Test: `src/features/stylist/__tests__/scoring.test.ts`

**Interfaces:**
- Produces:

```ts
export interface StylistPrefs {
  preferredStyles: string[];
  favoriteColors: ColorFamily[];
  avoidColors: ColorFamily[];
  recentlyWornIds: ReadonlySet<string>;
}
export function scoreOutfit(outfit: Outfit, req: DayRequirement, prefs: StylistPrefs): { score: number; notes: string[] };
```

Scoring, starting at 50, clamped to 0-100, over core items plus footwear:

| Criterion | Points |
|---|---|
| Non-neutral colour families: 0 or 1 | +20 |
| exactly 2 | +8 |
| 3 or more | -15 |
| Bold patterns: at most 1 | +10 |
| 2 or more | -15 |
| All formality levels equal | +10 |
| Formality spread of 1 | +5 |
| Any item shares a preferred style | +10 |
| Desired look satisfied (table below) | +10 |
| A favourite colour present | +5 |
| An avoided colour present | -20 |
| Each core item in `recentlyWornIds` | -8 |
| `comfortFirst` and footwear `isHeel` | -15 |

Look mapping (case-insensitive substring of `req.look`): `elegant` needs a style in classic, glamorous, quiet luxury; `romantic` needs romantic; `sexy` needs glamorous or any `coverage: low` item; `casual` needs casual; `statement` needs any `statement: true` item; `minimal` needs all `solid` and at most 1 non-neutral family.

Each applied criterion pushes a short phrase to `notes` (for example `one accent colour against neutrals`), used later for the templated rationale.

- [ ] **Step 1: Write the failing tests.** One test per row asserting the delta against an otherwise identical neutral, solid, same-formality baseline outfit (baseline score is `50 + 20 + 10 + 10 = 90`); a test that the result never exceeds 100 or drops below 0.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 3: Candidate generation

**Files:**
- Create: `src/features/stylist/engine/candidates.ts`
- Test: `src/features/stylist/__tests__/candidates.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Candidate { core: EngineItem[]; footwear: EngineItem; score: number; notes: string[]; signature: string } // signature = sorted core ids joined by '|'
export interface GapReason { slot: 'top' | 'bottoms' | 'shoes' | 'outfit'; reason: string }
export function generateCandidates(items: EngineItem[], req: DayRequirement, prefs: StylistPrefs, opts?: { perSlot?: number; keep?: number }): { candidates: Candidate[]; gaps: GapReason[] };
```

Defaults `perSlot` 12, `keep` 8. Slot filter: an item is eligible when it individually passes `formality_band`, `warmth_band`, `activity` and `modesty` for the day. Each slot (tops, bottoms, dresses, sets, footwear) is ranked by a single-item score and cut to `perSlot`. Cores are every top x bottom, each dress, each set; each core is paired with the footwear giving the best `scoreOutfit` that also passes `formality_spread`. Sorted by score, ties broken by signature for determinism. When a slot has no eligible item, `gaps` names it with the band, for example `no shoes at dressiness 4-5` (levels use the Phase 2 labels in user-facing text: `no shoes at Business to Formal`).

- [ ] **Step 1: Write the failing tests.** Using `female-full` with truth attributes: an interview day (4-5, 45/35°F) yields at least 1 candidate and every candidate has zero `violatedRules`; the result is identical across two calls; `keep: 3` returns 3; `female-sparse` on a formal day returns zero candidates and a gap whose reason contains `Formal`; a day with `skip: 'uniform'` returns no candidates and no gaps.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 4: Week assignment with repair

**Files:**
- Create: `src/features/stylist/engine/weekAssign.ts`
- Test: `src/features/stylist/__tests__/weekAssign.test.ts`

**Interfaces:**
- Produces:

```ts
export interface WeekAssignment { date: string; pick: Candidate | null; alternatives: Candidate[] } // alternatives: up to 3 incl. pick, all rotation-valid at assignment time
export function assignWeek(input: {
  dates: string[];
  candidatesByDate: Record<string, Candidate[]>;
  preservedUse?: Record<string, number>;        // core item id -> uses on preserved days
  preservedSignatures?: string[];
  maxUses?: number;                             // default 2
}): WeekAssignment[];                           // same order as dates
```

Algorithm: process dates in ascending order of candidate count (scarcest first, ties by date); for each, take the highest-scoring candidate whose core items are all under `maxUses` and whose signature is unused; record uses. A date with no rotation-valid candidate gets `pick: null`. Never mutate or trim a candidate.

- [ ] **Step 1: Write the failing tests.** Seven days whose top candidate all share one top: that top is used exactly twice and the other days pick their next candidate; `preservedUse: { top1: 2 }` means `top1` is never picked; two days with identical single candidates: the second gets `pick: null`; a day with one candidate is assigned before a day with eight even if later in the week; output order equals input `dates` order.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 5: Finishing and rationale

**Files:**
- Create: `src/features/stylist/engine/finish.ts`
- Create: `src/features/stylist/engine/rationale.ts`
- Test: `src/features/stylist/__tests__/finish.test.ts`

**Interfaces:**
- Produces:
  - `finishOutfit(candidate: Candidate, items: EngineItem[], req: DayRequirement, prefs: StylistPrefs): Outfit` adds the best-scoring eligible outerwear when `req.outerwearRequired`, and at most one bag whose formality is within 1 of the core.
  - `templatedRationale(outfit: Outfit, req: DayRequirement, notes: string[]): string` returns one sentence: `{req.label}: {first two notes joined by " and "}.` and appends ` Layered for the cold.` when outerwear was added.
  - `gapRationale(gaps: GapReason[]): string` returns `Your wardrobe has {reasons joined by "; "} for this day. Add pieces or tap Find to complete it.`

- [ ] **Step 1: Write the failing tests.** Outerwear is added on a required day and absent on a warm day; no outerwear is added when none is eligible; never more than one bag; exact strings for `templatedRationale` and `gapRationale` on fixed inputs.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 6: Model chooser

**Files:**
- Create: `src/features/stylist/engine/chooser.ts`
- Test: `src/features/stylist/__tests__/chooser.test.ts`

**Interfaces:**
- Produces:

```ts
export interface ChooserChoice { date: string; choice: number; name: string; rationale: string }
export type ChooserGenerate = (prompt: string, schema: Record<string, unknown>) => Promise<{ days: ChooserChoice[] }>;
export function buildChooserPrompt(input: { assignments: WeekAssignment[]; requirements: Record<string, DayRequirement>; userGender: 'male' | 'female' | null; preferenceText?: string | null }): string;
export async function chooseAndExplain(input: Parameters<typeof buildChooserPrompt>[0], generate: ChooserGenerate): Promise<Record<string, ChooserChoice>>; // keyed by date; missing or invalid days omitted
export function applyChoices(assignments: WeekAssignment[], choices: Record<string, ChooserChoice>, maxUses?: number): Array<{ date: string; pick: Candidate | null; name?: string; rationale?: string }>;
```

The prompt lists each day's label, desired look, and its numbered alternatives (item names, colours, dressiness and warmth labels), and asks for the best option per day considering the week as a whole, a 2-4 word outfit name, and a 1-2 sentence rationale written to the user that mentions the occasion and why the pieces work together. It states: choose only by index; never name an item not listed. `applyChoices` walks days in date order and accepts a choice only if the index is in range and the resulting week still satisfies rotation; otherwise it keeps the engine's pick and drops that day's model name and rationale. `chooseAndExplain` catches every error and returns `{}`.

- [ ] **Step 1: Write the failing tests.** Out-of-range index keeps the engine pick; a choice that would create a third use of a top is rejected; a `generate` that throws yields `{}` and `applyChoices` returns all engine picks; a valid choice changes the pick and carries name and rationale; the prompt contains every alternative's item names and no item outside the alternatives.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 7: Orchestrator and the zero-violation gate

**Files:**
- Create: `src/features/stylist/engine/planWeek.ts`
- Test: `src/features/stylist/__tests__/planWeek.eval.test.ts`

**Interfaces:**
- Consumes: Tasks 1-6; `buildDayRequirement`, `runEval`, `EVAL_SCENARIOS` (Phase 1).
- Produces:

```ts
export interface PlanWeekInput {
  wardrobeItems: SavedWardrobeItem[];
  userGender: 'male' | 'female' | null;
  context: WeeklyPlanningContext;
  dates: string[];
  forecastByDate: Record<string, { tempHighF: number; tempLowF: number; chanceOfRain: number; condition: string } | null>;
  prefs: StylistPrefs;
  preferenceText?: string | null;
  preservedOutfits?: Record<string, PlannedOutfit>;
  generate?: ChooserGenerate;                    // omitted = deterministic only
}
export async function planWeek(input: PlanWeekInput): Promise<WeeklyPlanDraft>;
export async function planDay(input: PlanWeekInput & { date: string; excludeSignatures: string[] }): Promise<WeeklyPlanDraftDay>;
```

`planWeek` returns preserved days untouched, converts each finished `Outfit` to a `PlannedOutfit` (items ordered core, footwear, outerwear, accessories; `source: 'wardrobe'`; `missingSlots` and gap rationale for null picks; `name` `Uniform day` and empty items for skipped days). `planDay` treats the other dates' outfits as preserved.

- [ ] **Step 1: Write the gate test.**

```ts
const withTruthAsModel = (w: FixtureWardrobe) => w.items.map(i => ({ ...i, style_attributes: { ...i.style_attributes, categorization: { ...i.style_attributes?.categorization, stylist: { ...w.truth.get(i.id)!.attrs, confidence: 1 } } } }));
test('engine with accurate attributes: zero hard-rule violations on all 12 scenarios', async () => {
  const report = await runEval(async (s, w) => {
    const draft = await planWeek(toInput(s, withTruthAsModel(w), w.userGender));   // no generate
    return draft.days.map(d => ({ date: d.date, itemIds: d.outfit.items.map(i => i.wardrobeItemId!) }));
  });
  expect(report.totalViolations).toBe(0);
});
test('full wardrobes plan every non-skipped day', async () => { /* f-office-cold and m-office-pro: gapDays === 0 */ });
test('engine with heuristic-only attributes: report violations', async () => { /* console.log(formatEvalReport(report)); expect(report.totalViolations).toBeLessThanOrEqual(8) */ });
test('planDay excludes the given signature and respects rotation', async () => { /* ... */ });
test('empty wardrobe: seven honest gaps, no throw', async () => { /* ... */ });
```

- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement `planWeek` and `planDay`.**
- [ ] **Step 4: Run and confirm pass.** `CI=true npx jest src/features/stylist --runInBand --forceExit`. If the truth-attribute test reports violations, the engine is wrong: fix the engine, never the auditor or the scenarios. Record the heuristic-only count in `docs/superpowers/evals/2026-11-gem-baseline.md`.
- [ ] **Step 5: Commit.**

### Task 8: Route the live planner through the engine

**Files:**
- Modify: `src/services/structuredWeeklyPlannerService.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`generateStructuredWeeklyPlan`, near line 3001)
- Create: `src/features/stylist/buildStylistPrefs.ts`
- Test: update `src/services/__tests__/structuredWeeklyPlannerService.test.ts`; create `src/features/stylist/__tests__/buildStylistPrefs.test.ts`

**Interfaces:**
- Produces:
  - `buildStylistPrefs(input: { profile: PersonalizationProfile; avoidColors?: string[]; recentlyWornIds: string[] }): StylistPrefs` (maps profile styles through `resolveStyleId`, colours through `colorFamilyOf`)
  - `StructuredWeeklyPlannerInput` gains `userGender`, `forecastByDate`, `prefs`; `weatherByDate` and `visualReviewLimit` are removed.
  - `StructuredWeeklyPlannerService.plan` delegates to `planWeek`, supplying a `generate` built on `GeminiService.generateStructuredSingleTurn` with `thinkingConfig: { thinkingBudget: 1024 }`, 3,000 output tokens, and an 18-second timeout after which the deterministic result is returned.

- [ ] **Step 1: Update the tests.** Replace prompt-wording assertions with: the service returns 7 days; a failing `generate` still returns a plan; the model call receives only candidate alternatives. `buildStylistPrefs` maps `['Smart Casual', 'old money']` to `['smart casual', 'quiet luxury']` and `['navy']` to `['blue']`.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement the service change, then the screen change.** In the screen, build `forecastByDate` from `weeklyForecast.days` (numeric fields), `userGender` from `onboardingProfile.gender`, and `prefs` from `buildStylistPrefs`. The summary line becomes `I planned your week.` or, with gaps, the existing honest-gaps sentence.
- [ ] **Step 4: Run and confirm pass.** `CI=true npx jest src/services/__tests__/structuredWeeklyPlannerService.test.ts src/features/stylist src/features/chat --runInBand --forceExit`, then `npx tsc --noEmit 2>&1 | grep -E "structuredWeeklyPlanner|GeminiChatScreen" || echo OK` (compare against the pre-existing error baseline for the screen file).
- [ ] **Step 5: Commit.**

### Task 9: Wear tracking

**Files:**
- Create: `supabase/migrations/20261112120000_add_planned_outfit_worn_status.sql`
- Modify: `src/features/planner/types.ts` (`PlannedOutfit`)
- Modify: `src/services/plannedOutfitService.ts`
- Modify: `src/lib/store/plannerStore.ts`
- Create: `src/features/planner/wearPrompt.ts`
- Modify: `src/features/planner/PlannerSheet.tsx`
- Test: `src/features/planner/__tests__/wearPrompt.test.ts`, extend `src/services/__tests__/plannedOutfitService.test.ts`, `src/lib/store/__tests__/plannerStore.test.ts`

**Interfaces:**
- Produces:
  - Migration: `alter table public.planned_outfits add column if not exists worn_status text null check (worn_status in ('worn','changed','skipped')), add column if not exists worn_confirmed_at timestamptz null;`
  - `export type WornStatus = 'worn' | 'changed' | 'skipped'`; `PlannedOutfit.wornStatus?: WornStatus`
  - `plannedOutfitService.setWornStatus(input: { userId: string; dateKey: string; status: WornStatus }): Promise<void>`
  - `plannerStore.setWornStatus(date: string, status: WornStatus): void`
  - `shouldAskWear(day: PlannedDay, today: string): boolean` true when the day has an outfit with items, no `wornStatus`, and the date is today or up to 6 days before.
  - `recentlyWornItemIds(days: Record<string, PlannedDay>, today: string, windowDays?: number): string[]` wardrobe item ids from outfits in the last 21 days whose status is not `skipped` and not `changed`.

- [ ] **Step 1: Write the failing tests** for `shouldAskWear` (today true, 6 days ago true, 7 days ago false, tomorrow false, answered false, empty outfit false) and `recentlyWornItemIds` (skipped and changed excluded, 22 days ago excluded, unanswered past days included).
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement helpers, service, store, and the migration file.** Reads must tolerate the column being absent (same fallback pattern as `attribute_overrides` in `searchItemToWardrobeService.ts:1045`).
- [ ] **Step 4: Add the prompt to `PlannerSheet`.** Under the selected day's outfit when `shouldAskWear` is true: the question and three buttons with the exact copy. Tapping writes through the store and hides the row.
- [ ] **Step 5: Feed freshness.** In `generateStructuredWeeklyPlan`, pass `recentlyWornItemIds(plannerDays, today)` into `buildStylistPrefs`.
- [ ] **Step 6: Run and confirm pass.** Ask the user before applying the migration to the hosted project.
- [ ] **Step 7: Commit.**

### Task 10: "Try another look" per day

**Files:**
- Modify: `src/features/chat/components/WeeklyPlanCollages.tsx`
- Modify: `src/features/chat/GeminiChatScreen.tsx`
- Test: `src/features/chat/__tests__/regenerateDay.test.ts`

**Interfaces:**
- Consumes: `planDay` (Task 7).
- Produces: `WeeklyPlanCollages` prop `onRegenerateDay?: (dateKey: string) => void`; a pure helper `buildRegenerateInput(args): PlanWeekInput & { date: string; excludeSignatures: string[] }` in `src/features/stylist/buildRegenerateInput.ts` that turns the message's other days into `preservedOutfits` and the current day's core ids into `excludeSignatures`.

- [ ] **Step 1: Write the failing test** for `buildRegenerateInput`: the target date is absent from `preservedOutfits`; the other six are present; `excludeSignatures` holds the sorted core ids of the current outfit.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** The button appears on each unsaved day card. While running it shows the existing skeleton for that card only. If `planDay` returns a gap, keep the current outfit and show `No other look fits this day from your wardrobe.`
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 11: Remove the superseded planner paths

**Files:**
- Delete: `src/services/weeklyPlanPipeline.ts`, `src/services/fashionGuide.ts`, `src/services/structuredWeeklyPlannerModel.ts` and their tests
- Modify: `src/features/chat/GeminiChatScreen.tsx` (remove `startLegacyWeeklyPlanChat`, `STRUCTURED_WEEKLY_PLANNER_ENABLED`, and their imports)
- Modify: `src/services/styleRulesEngine.ts` (keep only `findOutfitColorClash`, used by `outfitValidator.ts`)
- Rename: `src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts` to `enginePlanner.live.test.ts`, retargeted from the old planner to `planWeek` with a proxy-backed `generate` (the old planner it imported no longer exists; its recorded numbers stay in `docs/superpowers/evals/2026-11-gem-baseline.md`). Task 12 runs this file.

- [ ] **Step 1: Confirm nothing else imports them.** `grep -rnE "weeklyPlanPipeline|fashionGuide|structuredWeeklyPlannerModel|buildStylingConstraints|getWardrobeGraph" src --include='*.ts' --include='*.tsx' | grep -v __tests__`. Any remaining hit outside the files above stops this task and is reported.
- [ ] **Step 2: Delete and remove.** `wardrobeGraphService.ts` is deleted only if Step 1 shows no other importer.
- [ ] **Step 3: Verify.** `CI=true npx jest src/features src/services --runInBand --forceExit` and `npx tsc --noEmit` shows no new errors against the pre-task baseline.
- [ ] **Step 4: Commit.**

### Task 12: Live verification

- [ ] **Step 1: Ask the user** before running the live evaluation (12 chooser calls).
- [ ] **Step 2: Run the eval with the real chooser** by adapting the Phase 1 live test to call `planWeek` with a proxy-backed `generate`. Expected: `totalViolations === 0`, because the model only chooses among validated candidates.
- [ ] **Step 3: Append the result** to `docs/superpowers/evals/2026-11-gem-baseline.md` next to the Phase 1 baseline, and commit.
- [ ] **Step 4: On-device check** (report honestly if not done): plan a week as a male and a female test account; confirm rationale text differs per day, a cold day includes outerwear, and `Try another look` changes the outfit.
