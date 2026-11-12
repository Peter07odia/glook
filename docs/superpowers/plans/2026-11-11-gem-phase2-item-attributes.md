# Gem Phase 2: Stylist Item Attributes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every wardrobe item resolves to a complete `StylistAttributes` record (formality, warmth, colour family, coverage, activity, effective gender), and the user can correct the ones the AI got wrong.

**Architecture:** A pure resolver merges three sources per field: user override, model-derived value, deterministic heuristic. New items get model values from the vision prompt; existing items are backfilled by a text-only batched model call. Overrides reuse the existing `user_favorites.attribute_overrides` JSON column.

**Tech Stack:** TypeScript, React Native, Supabase (no migration), Gemini through the `gemini-chat` proxy, Jest.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (sections "Stylist attributes", "UI changes: Wardrobe")

**Depends on:** Phase 1 (`src/features/stylist/types.ts`, fixture wardrobes).

## Global Constraints

- Tests: `CI=true npx jest <path> --runInBand --forceExit`.
- Branch: `feat/gem-phase2-item-attributes`. Stage only files named in a task.
- No database migration. `attribute_overrides` must stay under its 2,000-byte check constraint.
- All model calls go through `GeminiService` (the `gemini-chat` proxy). No image is re-uploaded for backfill.
- No paid live model tests without asking the user first. Unit tests inject fakes.
- Level labels shown to users, exactly: Dressiness = `Sporty`, `Casual`, `Smart casual`, `Business`, `Formal` (levels 1-5). Warmth = `Very light`, `Light`, `Medium`, `Warm`, `Very warm` (levels 1-5). Made for = `Women`, `Men`, `Anyone`.

## Review Focus

- Editing colours on an item must not erase a previously saved formality, warmth or gender override (the current update replaces the whole `attribute_overrides` object).
- Model output with out-of-range or missing values (formality `7`, warmth `"hot"`): clamp or drop the field and fall back to the heuristic, never store garbage.
- An item with no `style_attributes` at all (legacy search save): the heuristic still returns a full record from name and category.
- Backfill interrupted mid-run (app closed): the next run resumes with the remaining items and does not re-process finished ones.
- A man's wardrobe containing an untagged dress or heels: effective gender is `female` and the item is filtered out of his outfits.

---

### Task 1: Canonical colour and neutral helpers

**Files:**
- Modify: `src/features/wardrobe/wardrobeLibrary.ts` (export the existing `canonicalColor`)
- Create: `src/features/stylist/attributes/color.ts`
- Test: `src/features/stylist/__tests__/color.test.ts`

**Interfaces:**
- Produces:
  - `colorFamilyOf(name: string | null | undefined): ColorFamily | null` (delegates to `canonicalColor`)
  - `isNeutralColor(name: string | null | undefined): boolean` (true for black, white, grey, beige, brown families and for names containing `navy` or `denim`)
  - `colorValueOf(name: string | null | undefined): 'light' | 'mid' | 'dark'`

- [ ] **Step 1: Write the failing tests.**

```ts
expect(colorFamilyOf('burgundy')).toBe('red');
expect(colorFamilyOf('navy')).toBe('blue');
expect(colorFamilyOf(undefined)).toBeNull();
expect(isNeutralColor('navy')).toBe(true);
expect(isNeutralColor('light wash denim')).toBe(true);
expect(isNeutralColor('cobalt')).toBe(false);
expect(colorValueOf('ivory')).toBe('light');
expect(colorValueOf('charcoal')).toBe('dark');
expect(colorValueOf('olive')).toBe('mid');
```

- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** Export `canonicalColor` unchanged. `colorValueOf` uses two word lists (light: white, ivory, cream, pastel, blush, sky, light, pale, beige, sand; dark: black, navy, charcoal, burgundy, forest, chocolate, espresso, dark, deep, plum); everything else is `mid`.
- [ ] **Step 4: Run and confirm pass.** Also run `CI=true npx jest src/features/wardrobe --runInBand --forceExit` to confirm the export changed nothing.
- [ ] **Step 5: Commit.**

### Task 2: Heuristic attribute derivation

**Files:**
- Create: `src/features/stylist/attributes/heuristics.ts`
- Test: `src/features/stylist/__tests__/heuristics.test.ts`

**Interfaces:**
- Consumes: Task 1 helpers; `wardrobeItemCategory` from `src/features/chat/categoryInference.ts`; `inferGenderSignalFromText`, `normalizeItemTarget` from `src/lib/personalization.ts`.
- Produces: `deriveStylistAttributes(item: SavedWardrobeItem): StylistAttributes` with `source: 'heuristic'`, and `impliedGenderFromGarment(text: string): 'male' | 'female' | null`.

Rules the implementation encodes (text = name + sub-category + description, lowercased):

- **activity**: `athletic` if text matches gym, workout, running, sports bra, leggings with "athletic" or "gym", track pants, or occasions is only `workout`; `swim` for bikini, swimsuit, swim trunks; `lounge` for pajama, loungewear, robe; `sleep` for sleepwear; else `everyday`.
- **formality**: start from the highest-ranked occasion present (`workout` 1, `casual` or `beach` or `travel` 2, `work` or `date` 3, `business` 4, `evening` or `formal` or `wedding` 5; `party` 4); then garment keywords set a floor or ceiling: suit, tuxedo, gown, oxford shoe, court heel at least 4; blazer, loafer, trouser, blouse at least 3; hoodie, sneaker, tee, jogger, denim short at most 2; no signal gives 2. Athletic, swim, lounge and sleep items are always 1.
- **warmth**: material first (linen, mesh, chiffon 1; cotton tee, silk, jersey 2; denim, twill, poplin 3; wool, fleece, knit, corduroy, leather 4; down, puffer, shearling, heavy wool coat 5); then sleeve and length words (sleeveless, tank, shorts, sandal lower by 1 to a minimum of 1; long sleeve, turtleneck, boot raise by 1 to a maximum of 5); then seasons (only `summer` caps at 2; only `winter` floors at 4); default 3.
- **patternScale**: `solid` if patterns is empty or contains solid; `bold` for floral, animal, graphic, plaid, large stripe, tie-dye; otherwise `small`.
- **statement**: true when patternScale is `bold`, or the colour is non-neutral with value not `dark`, or text matches sequin, metallic, neon, embellished.
- **coverage**: `low` for crop, mini, bodycon, backless, bralette, plunging, short shorts, sheer; `high` for maxi, long sleeve, turtleneck, wide-leg trouser, coat; else `medium`.
- **effectiveGender**: per the spec order. `impliedGenderFromGarment` returns `female` for dress, gown, skirt, blouse, heels, pumps, bra, bralette, camisole; `male` for tie, boxer, briefs with "men", tuxedo; else null.

- [ ] **Step 1: Write the failing tests.** Hand-written cases for each rule (one assertion per bullet above), then two accuracy tests against Phase 1 fixtures:

```ts
test('agrees with ground truth on the base fixtures', () => {
  const all = ['female-full', 'male-full', 'female-sparse', 'male-sparse', 'mixed-untagged'].flatMap(id => {
    const w = getFixtureWardrobe(id as any);
    return w.items.map(i => ({ got: deriveStylistAttributes(i), want: w.truth.get(i.id)!.attrs }));
  });
  const within1 = (k: 'formality' | 'warmth') => all.filter(x => Math.abs(x.got[k] - x.want[k]) <= 1).length / all.length;
  expect(within1('formality')).toBeGreaterThanOrEqual(0.9);
  expect(within1('warmth')).toBeGreaterThanOrEqual(0.9);
  expect(all.every(x => x.got.activity === x.want.activity)).toBe(true);
});
test('untagged female garments in a male wardrobe resolve to female', () => {
  const w = getFixtureWardrobe('mixed-untagged');
  const untagged = w.items.filter(i => i.gender_target === 'unknown' && w.truth.get(i.id)!.attrs.effectiveGender === 'female');
  expect(untagged).toHaveLength(6);
  expect(untagged.every(i => deriveStylistAttributes(i).effectiveGender === 'female')).toBe(true);
});
test('an item with no style_attributes still gets a full record', () => {
  const a = deriveStylistAttributes({ id: 'x', name: 'Black Leather Ankle Boots', category_type: 'footwear' } as any);
  expect(a).toMatchObject({ formality: expect.any(Number), warmth: expect.any(Number), colorFamily: 'black', activity: 'everyday', source: 'heuristic' });
});
```

- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** One small function per attribute; no model call.
- [ ] **Step 4: Run and confirm pass.** If the 0.9 thresholds fail, fix the rules, not the threshold or the fixtures.
- [ ] **Step 5: Commit.**

### Task 3: Resolver and gender filter fix

**Files:**
- Create: `src/features/stylist/attributes/resolve.ts`
- Modify: `src/services/wardrobeContextService.ts` (`isGenderAllowed`)
- Modify: `src/services/searchItemToWardrobeService.ts:69` (widen the `attribute_overrides` type)
- Test: `src/features/stylist/__tests__/resolve.test.ts`, extend `src/services/__tests__/wardrobeContextService.test.ts`

**Interfaces:**
- Produces:
  - `export interface ModelStylistAttributes { formality?: number; warmth?: number; colorValue?: string; patternScale?: string; statement?: boolean; coverage?: string; activity?: string; confidence?: number }`
  - `normalizeModelStylist(raw: unknown): Partial<StylistAttributes> & { confidence?: number }` (drops any field outside its union or 1-5 range)
  - `resolveStylistAttributes(item: SavedWardrobeItem): StylistAttributes`
  - `toStylistItem(item: SavedWardrobeItem): StylistItem | null` (null when the item has no resolvable category)
  - `attribute_overrides` type becomes `Partial<Record<'colors'|'seasons'|'occasions', string[]>> & { formality?: number; warmth?: number; gender?: 'male' | 'female' | 'unisex' } | null`
  - `isGenderAllowed` keeps its signature; when the stored target is unknown and the title has no explicit gender word, it now falls back to `impliedGenderFromGarment`.

Per field: override (`attribute_overrides.formality`, `.warmth`, `.gender`, and `.colors[0]` for colour family) wins; else the normalized model value at `style_attributes.categorization.stylist`; else the heuristic. `source` is `override` if any override applied, else `model` if any model field applied, else `heuristic`.

- [ ] **Step 1: Write the failing tests.**

```ts
const base = { id: 'i1', name: 'White Cotton Tee', category_type: 'tops', style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { formality: 2, warmth: 2, confidence: 0.9 } } } } as any;
expect(resolveStylistAttributes(base)).toMatchObject({ formality: 2, warmth: 2, source: 'model' });
expect(resolveStylistAttributes({ ...base, attribute_overrides: { formality: 4 } })).toMatchObject({ formality: 4, warmth: 2, source: 'override' });
expect(resolveStylistAttributes({ ...base, attribute_overrides: { gender: 'male' } }).effectiveGender).toBe('male');
// garbage from the model falls through to the heuristic
const bad = { ...base, style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { formality: 7, warmth: 'hot' } } } };
expect(resolveStylistAttributes(bad)).toMatchObject({ source: 'heuristic' });
expect(normalizeModelStylist({ formality: 7, coverage: 'huge', activity: 'swim' })).toEqual({ activity: 'swim' });
expect(toStylistItem({ id: 'z', name: 'Mystery' } as any)).toBeNull();
// gender filter
expect(isGenderAllowed('unknown', ['male', 'unisex', 'unknown'], 'Pleated Midi Skirt')).toBe(false);
expect(isGenderAllowed('unknown', ['male', 'unisex', 'unknown'], 'Grey Crewneck Sweater')).toBe(true);
```

- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.** Also run `CI=true npx jest src/services/__tests__/wardrobeContextService.test.ts src/features/chat --runInBand --forceExit`; existing gender tests must still pass.
- [ ] **Step 5: Commit.**

### Task 4: Vision prompt and storage for new items

**Files:**
- Modify: `src/services/visionAnalysisService.ts` (`PROMPTS.FASHION_ITEM` near line 109, `FASHION_ITEM_RESPONSE_SCHEMA` near line 237)
- Modify: `src/types/vision.ts` (`VisionAnalysisResult`)
- Modify: `src/services/itemCategorizationService.ts:260` (`buildUpdatedStyleAttributes`)
- Test: `src/services/__tests__/itemCategorizationStylist.test.ts`

**Interfaces:**
- Consumes: `ModelStylistAttributes`, `normalizeModelStylist` (Task 3).
- Produces: `VisionAnalysisResult.stylist?: ModelStylistAttributes`; `style_attributes.categorization.stylist` written on categorization.

- [ ] **Step 1: Write the failing test.** Export a pure helper `buildCategorizationStylist(analysis: VisionAnalysisResult): ModelStylistAttributes | undefined` from `itemCategorizationService.ts` and assert it returns the normalized `analysis.stylist`, returns `undefined` when absent, and drops out-of-range values. Assert `FASHION_ITEM_RESPONSE_SCHEMA.properties.stylist` exists with `formality` and `warmth` typed `integer` with `minimum: 1, maximum: 5` (export the schema for the test).
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** Add this block to the prompt JSON structure and a matching schema object (not in `required`):

```
  "stylist": {
    "formality": 1-5 (1 athletic or lounge, 2 casual, 3 smart casual, 4 business, 5 formal or evening),
    "warmth": 1-5 (1 hot weather only, 2 light, 3 mid-weight, 4 warm, 5 deep winter),
    "colorValue": "light|mid|dark",
    "patternScale": "solid|small|bold",
    "statement": true|false,
    "coverage": "low|medium|high",
    "activity": "everyday|athletic|swim|lounge|sleep",
    "confidence": 0.0-1.0
  }
```

  In `buildUpdatedStyleAttributes`, set `existing.categorization.stylist = buildCategorizationStylist(analysis)`.
- [ ] **Step 4: Run and confirm pass.** Also `CI=true npx jest src/services/__tests__ -t "categoriz" --runInBand --forceExit`.
- [ ] **Step 5: Commit.**

### Task 5: Text-only backfill for existing items

**Files:**
- Create: `src/services/stylistBackfillService.ts`
- Test: `src/services/__tests__/stylistBackfillService.test.ts`

**Interfaces:**
- Consumes: `normalizeModelStylist` (Task 3); `GeminiService.generateStructuredSingleTurn`.
- Produces:

```ts
export interface BackfillDeps {
  generate?: (prompt: string, schema: Record<string, unknown>) => Promise<{ items: Array<{ id: string } & ModelStylistAttributes> }>;
  save?: (itemId: string, stylist: ModelStylistAttributes) => Promise<void>;
}
export class StylistBackfillService {
  constructor(deps?: BackfillDeps);
  needsBackfill(item: SavedWardrobeItem): boolean;      // no categorization.stylist
  run(items: SavedWardrobeItem[], opts?: { batchSize?: number; maxBatches?: number }): Promise<{ processed: number; remaining: number }>;
}
export const stylistBackfillService: StylistBackfillService;
```

Defaults: `batchSize` 20, `maxBatches` 3 per run. The prompt lists, per item, `id`, name, category, sub-category, description, colours, materials, patterns, occasions, seasons, and asks for the Task 4 `stylist` fields. Generation uses `thinkingConfig: { thinkingBudget: 0 }` and 4,000 output tokens. The default `save` reads the row's `style_attributes`, sets `categorization.stylist`, and updates `fashion_items` (same read-merge-write as `manuallyUpdateCategory` in `itemCategorizationService.ts:584`). A batch that throws is skipped and counted as remaining.

- [ ] **Step 1: Write the failing tests.** With injected fakes: 45 items needing backfill and defaults processes 45 in 3 calls of 20, 20, 5; `maxBatches: 1` processes 20 and reports 25 remaining; items already carrying `stylist` are not sent; a response naming an unknown id is ignored; a response with `formality: 9` saves the record without `formality`; a `generate` that throws on batch 2 still saves batches 1 and 3.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Wire the trigger.** In `src/components/screens/WardrobeScreen.tsx`, after a successful wardrobe load, call `void stylistBackfillService.run(items)` once per screen mount. Because the service only sends items lacking `stylist`, an interrupted run resumes naturally.
- [ ] **Step 6: Commit.**

### Task 6: Save overrides without clobbering

**Files:**
- Modify: `src/features/wardrobe/wardrobeItemDetails.ts`
- Modify: `src/services/wardrobeItemDetailsService.ts`
- Modify: `src/features/wardrobe/wardrobeLibrary.ts` (`applyWardrobeDetailsUpdate` near line 163)
- Test: extend `src/features/wardrobe/__tests__/wardrobeItemDetails.test.ts`, `src/services/__tests__/wardrobeItemDetailsService.test.ts`

**Interfaces:**
- Produces:
  - `export interface WardrobeStylistOverrides { formality?: Level; warmth?: Level; gender?: 'male' | 'female' | 'unisex' }`
  - `WardrobeDetailsUpdate.stylist?: WardrobeStylistOverrides`
  - `mergeAttributeOverrides(existing: unknown, attributes?: WardrobeAttributes, stylist?: WardrobeStylistOverrides): Record<string, unknown>`
  - `STYLIST_LEVEL_LABELS: { formality: readonly [string, string, string, string, string]; warmth: readonly [string, string, string, string, string] }` and `STYLIST_GENDER_LABELS` with the exact copy from Global Constraints.

`updateDetails` must read the current `attribute_overrides` and write `mergeAttributeOverrides(current, attributes, stylist)`.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(mergeAttributeOverrides({ formality: 4, colors: ['red'] }, { colors: ['blue'], seasons: [], occasions: [] }))
  .toEqual({ formality: 4, colors: ['blue'], seasons: [], occasions: [] });
expect(mergeAttributeOverrides({ colors: ['red'] }, undefined, { warmth: 5, gender: 'male' }))
  .toEqual({ colors: ['red'], warmth: 5, gender: 'male' });
expect(mergeAttributeOverrides(null, undefined, { formality: 9 as any })).toEqual({});   // out of range dropped
expect(STYLIST_LEVEL_LABELS.formality).toEqual(['Sporty', 'Casual', 'Smart casual', 'Business', 'Formal']);
```

  Service test: with a mocked Supabase chain returning `attribute_overrides: { formality: 4 }`, calling `updateDetails` with only `attributes` sends an update whose `attribute_overrides.formality` is still 4.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 7: Editor UI for dressiness, warmth and "made for"

**Files:**
- Modify: `src/components/ui/ProductPreviewModal.tsx` (the attribute editor that maps `WARDROBE_ATTRIBUTE_OPTIONS`, near line 964)
- Test: extend `src/components/ui/__tests__/productPreviewWardrobeEditingSource.test.ts`

**Interfaces:**
- Consumes: `STYLIST_LEVEL_LABELS`, `STYLIST_GENDER_LABELS`, `WardrobeStylistOverrides` (Task 6); `resolveStylistAttributes` (Task 3) for the initial selection.

- [ ] **Step 1: Write the failing test.** Following the existing source-level test style in that file, assert the modal source renders three new single-select sections titled `Dressiness`, `Warmth`, `Made for`, and passes `stylist` in the object given to `wardrobeItemDetailsService.updateDetails`.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** Three single-select chip rows below the existing Colours, Seasons, Occasions sections, reusing their chip styles. The initially selected chip is the resolved value. Only a value the user changed is sent as an override.
- [ ] **Step 4: Run and confirm pass**, then `npx tsc --noEmit 2>&1 | grep ProductPreviewModal || echo OK`.
- [ ] **Step 5: Commit.**

### Task 8: "Check these items" queue

**Files:**
- Create: `src/features/wardrobe/needsReview.ts`
- Modify: `src/components/screens/WardrobeScreen.tsx` (a banner in the same slot and style as `importSummaryBanner`)
- Test: `src/features/wardrobe/__tests__/needsReview.test.ts`

**Interfaces:**
- Produces: `needsStylistReview(item: SavedWardrobeItem): boolean` and `countNeedsReview(items: SavedWardrobeItem[]): number`.

An item needs review when it has no user override for formality and either its model `stylist.confidence` is below 0.6, or its effective gender is `unknown` and its category is tops, bottoms, dresses or footwear.

- [ ] **Step 1: Write the failing tests.** Confidence 0.5 with no override is true; the same item with `attribute_overrides.formality` set is false; confidence 0.9 with known gender is false; unknown gender on an accessory is false.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement the helper and the banner.** Banner copy: title `{n} items need a quick check`, body `Confirm dressiness and warmth so Gem styles them correctly.` Tapping it filters the grid to those items; tapping an item opens the existing editor. The banner is hidden when the count is 0.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 9: Verify against the evaluation set

- [ ] **Step 1: Run the whole stylist and wardrobe suite.** `CI=true npx jest src/features/stylist src/features/wardrobe src/services/__tests__ --runInBand --forceExit`. Expected: all pass.
- [ ] **Step 2: Type check.** `npx tsc --noEmit 2>&1 | grep -E "features/stylist|wardrobeItemDetails|stylistBackfill" || echo OK`. Expected: `OK`.
- [ ] **Step 3: Manual check on a device build** (state the result honestly if not done): open a wardrobe item, change Dressiness, change a colour, reopen, and confirm both persisted.
