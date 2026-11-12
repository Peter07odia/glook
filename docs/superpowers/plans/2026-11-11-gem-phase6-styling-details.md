# Gem Phase 6: Optional Styling Details Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can optionally tell Gem about their body type, height, colouring, modesty preference and heel tolerance, and both the planner and chat use those details.

**Architecture:** A `StylingDetails` record is stored inside the existing `profiles.style_preferences` JSON (no migration) and mirrored in the user store. Modesty and heel tolerance become engine inputs; colouring adds a soft score; body type and height are passed to the model as context for proportion advice only.

**Tech Stack:** React Native, Zustand, Supabase (existing column), Jest.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (section "UI changes: Profile")

**Depends on:** Phase 3 (`StylistPrefs`, `scoreOutfit`, `buildDayRequirement` usage), Phase 4 (`buildGemSystemInstruction`).

## Global Constraints

- Tests: `CI=true npx jest <path> --runInBand --forceExit`.
- Branch: `feat/gem-phase6-styling-details`. Stage only files named in a task.
- Every field is optional. Nothing here is added to mandatory onboarding. Skipping leaves behaviour exactly as before.
- The data is sensitive. It is stored only in the user's own `profiles` row, never sent to search providers, never included in analytics or logs, and removed by the existing account deletion.
- Body details are used only to suggest proportions that flatter. Gem never comments negatively on a body, never names a body type back to the user unless asked, and never uses weight.
- Screen copy, exactly: title `Styling details`; subtitle `Optional. Helps Gem suggest what flatters you. Only you can see this.`; clear button `Clear my details`; section titles `Body shape`, `Height`, `Colouring`, `Coverage`, `Heels`.
- Options, exactly: body shape `Rectangle`, `Triangle`, `Inverted triangle`, `Hourglass`, `Oval`, `Prefer not to say`; colouring `Warm`, `Cool`, `Neutral`, `Not sure`; coverage `No preference`, `More coverage`; heels `Any height`, `Low only`, `No heels`.

## Review Focus

- A user who sets nothing: planner and chat output is identical to before this phase (pinned by a test).
- `More coverage` set in Styling details and no `modest` chosen in the weekly intake: the day is still treated as modest.
- `No heels` with a formal event and a wardrobe whose only formal shoes are heels: an honest gap naming the reason, not heels.
- Clearing details removes them from the database row, not only from local state.
- A height typed as text or out of range (below 120 or above 220 cm): rejected at input, never stored.

---

### Task 1: Data model and persistence

**Files:**
- Create: `src/features/profile/stylingDetails.ts`
- Modify: `src/services/profileService.ts` (the `style_preferences` read near line 211 and write near line 169)
- Modify: `src/lib/store/userStore.ts` (`User`)
- Test: `src/features/profile/__tests__/stylingDetails.test.ts`

**Interfaces:**
- Produces:

```ts
export interface StylingDetails {
  bodyShape?: 'rectangle' | 'triangle' | 'inverted_triangle' | 'hourglass' | 'oval';
  heightCm?: number;                       // 120-220
  undertone?: 'warm' | 'cool' | 'neutral';
  coverage?: 'more';
  heels?: 'low' | 'none';
}
export function normalizeStylingDetails(raw: unknown): StylingDetails;        // drops unknown keys and invalid values
export function isEmptyStylingDetails(d: StylingDetails): boolean;
export function describeStylingDetailsForModel(d: StylingDetails): string | null;
// User.stylingDetails?: StylingDetails
// profileService: saveStylingDetails(userId: string, details: StylingDetails | null): Promise<void>  (null removes the key)
```

`describeStylingDetailsForModel` returns null when empty, otherwise one line, for example `Styling details (private, use silently, never comment negatively on the body): body shape hourglass; height 165 cm; warm colouring; prefers more coverage; no heels.` "Prefer not to say", "Not sure", "No preference" and "Any height" are stored as absent.

- [ ] **Step 1: Write the failing tests.** `normalizeStylingDetails({ bodyShape: 'pear', heightCm: 300, undertone: 'warm', extra: 1 })` equals `{ undertone: 'warm' }`; height `'tall'` is dropped; 120 and 220 are kept, 119 and 221 dropped; the description string matches exactly for a full record and is null for `{}`.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** `saveStylingDetails` reads the current `style_preferences`, sets or deletes the `stylingDetails` key, and writes the merged object, so other style preferences are preserved. The profile mapper populates `User.stylingDetails` through `normalizeStylingDetails`.
- [ ] **Step 4: Run and confirm pass.** Also `CI=true npx jest src/services/__tests__ -t profile --runInBand --forceExit`.
- [ ] **Step 5: Commit.**

### Task 2: Engine use of coverage and heels

**Files:**
- Modify: `src/features/stylist/engine/scoring.ts`, `src/features/stylist/engine/candidates.ts`, `src/features/stylist/buildStylistPrefs.ts` (Phase 3)
- Modify: `src/features/stylist/engine/planWeek.ts` (apply coverage to each day's requirement)
- Test: extend `src/features/stylist/__tests__/candidates.test.ts`, `scoring.test.ts`, `planWeek.eval.test.ts`

**Interfaces:**
- Produces: `StylistPrefs` gains `alwaysModest: boolean`, `heelLimit: 'any' | 'low' | 'none'`, `undertone: 'warm' | 'cool' | 'neutral' | null`. `EngineItem` gains `heelHeight: 'none' | 'low' | 'high'` (high for stiletto, pump, platform heel, high heel; low for kitten, block, low heel, wedge; else none), replacing the Phase 3 `isHeel` flag (`isHeel` becomes `heelHeight !== 'none'`).

Rules:
- `alwaysModest` sets `modest: true` on every day's requirement.
- `heelLimit: 'none'` makes any footwear with `heelHeight` other than `none` ineligible; `'low'` makes `high` ineligible. This is a slot filter, so a day with no eligible shoes is an honest gap whose reason reads `no shoes without heels at {band}`.
- Undertone soft score: +5 when the outfit's top or dress colour family suits the undertone (warm: red, orange, yellow, brown, beige, green; cool: blue, purple, pink, grey, white, black), 0 for neutral or null.

- [ ] **Step 1: Write the failing tests.** `heelLimit: 'none'` on `female-full` for a wedding day yields only flat footwear in every candidate; with a wardrobe whose only formality 4-5 shoes are heels it yields zero candidates and the exact gap reason; `alwaysModest` removes every candidate with a `coverage: low` core item on a day without the `modest` special; the undertone bonus is exactly 5; and the regression test: with all three at their defaults (`false`, `'any'`, `null`), `planWeek` output for all 12 scenarios deep-equals the output captured before this task.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** `buildStylistPrefs` accepts `stylingDetails` and maps it.
- [ ] **Step 4: Run and confirm pass.** The Phase 3 zero-violation gate must still pass.
- [ ] **Step 5: Commit.**

### Task 3: Model context

**Files:**
- Modify: `src/features/chat/agent/useGemAgentTurn.ts` (pass `stylingDetails` text), `src/features/stylist/engine/chooser.ts` (include it in `buildChooserPrompt`)
- Modify: `src/features/chat/agent/tools/presentOutfit.ts` and `buildOutfit.ts` only if they construct prefs themselves
- Test: extend `src/features/chat/agent/__tests__/systemInstruction.test.ts`, `src/features/stylist/__tests__/chooser.test.ts`

**Interfaces:**
- Consumes: `describeStylingDetailsForModel` (Task 1); `buildGemSystemInstruction({ stylingDetails })` (Phase 4, already accepts it).

- [ ] **Step 1: Write the failing tests.** With details set, the system instruction and the chooser prompt each contain the description line once; with none, neither contains the words `Styling details`.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 4: Styling details screen

**Files:**
- Create: `src/components/profile/StylingDetailsScreen.tsx`
- Create: `src/features/profile/stylingDetailsForm.ts`
- Modify: `src/components/ui/SettingsModal.tsx` (add a `Styling details` row to its stack navigation, beside Edit Profile)
- Test: `src/features/profile/__tests__/stylingDetailsForm.test.ts`

**Interfaces:**
- Produces:
  - `STYLING_OPTIONS` holding the exact option labels from Global Constraints mapped to stored values (or `undefined` for the "absent" choices).
  - `parseHeightInput(text: string, unit: 'cm' | 'ft'): number | null` (cm integer 120-220; feet and inches such as `5'6` or `5 6` converted and rounded; anything else null).
  - `formStateFromDetails(d: StylingDetails)` and `detailsFromFormState(state)` round-tripping without loss.

- [ ] **Step 1: Write the failing tests.** `parseHeightInput('165', 'cm')` is 165; `'5\'6'` in feet is 168; `'tall'` is null; `'300'` is null; choosing `Prefer not to say` produces no `bodyShape` key; the round trip of a full record is identical.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement the form logic and the screen.** Single-select chip rows per section reusing the onboarding chip styles; a height field with a cm / ft toggle; changes save on selection through `saveStylingDetails` and update the user store; `Clear my details` calls `saveStylingDetails(userId, null)` after a confirmation alert. Title and subtitle use the exact copy.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 5: One-time, dismissible invitation

**Files:**
- Create: `src/features/profile/stylingDetailsInvite.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (empty-state area near line 3905)
- Test: `src/features/profile/__tests__/stylingDetailsInvite.test.ts`

**Interfaces:**
- Produces: `shouldShowStylingInvite(input: { details: StylingDetails | undefined; dismissedAt: number | null; savedOutfitCount: number }): boolean` true only when details are empty, the invite was never dismissed, and the user has saved at least 2 outfits. Dismissal is stored in AsyncStorage under `styling_details_invite_dismissed_{userId}`.

- [ ] **Step 1: Write the failing tests** for the four combinations.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** A small card in the chat empty state: `Want sharper suggestions? Add optional styling details.` with `Add details` (opens the screen) and `Not now` (dismisses permanently).
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 6: Verification

- [ ] **Step 1: Full suites.** `CI=true npx jest src/features/stylist src/features/profile src/features/chat --runInBand --forceExit`. Expected: all pass, including the Phase 3 zero-violation gate.
- [ ] **Step 2: Privacy check.** `grep -rnE "stylingDetails|bodyShape|undertone" src --include='*.ts' --include='*.tsx' | grep -iE "logger|console\.|analytics|search"`. Expected: no matches.
- [ ] **Step 3: On-device check** (report honestly if not done): set `No heels` and plan a week with a formal event; set and then clear details and confirm the `profiles.style_preferences` row no longer has the key; confirm a user who skips sees no change.
