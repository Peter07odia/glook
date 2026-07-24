# Chat Phase 2: Shared Style Ontology + Intent-Aware Context Assembler — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Gem understand fashion styles consistently across the app and ground free-form chat in the user's real wardrobe, while keeping the weekly planner strict (owned-only) and chat flexible (wardrobe-first, then suggest gaps).

**Architecture:** Two sequential sub-plans. **Sub-plan A** creates one canonical style ontology (15 styles, aliases, style DNA) and routes onboarding, chat intent, and vision through it — killing the "quiet luxury → budget" class of misread. **Sub-plan B** builds a mode-aware context assembler so every chat turn receives the same rich wardrobe grounding the weekly planner already uses, with a `ownershipPolicy` that stays strict for the planner and wardrobe-first-then-suggest for chat. B depends on A.

**Tech Stack:** React Native 0.81 + Expo SDK 54, TypeScript, Jest (jest-expo preset), Supabase. No new dependencies.

## Global Constraints

- No new npm dependencies. (CLAUDE.md: prefer existing services over new abstractions.)
- No browser-only APIs (`localStorage`, `window`, `document`). Use React Native / AsyncStorage.
- TDD: every new function gets a failing test first. Run with `npx jest <path>` (never `--testPathIgnorePatterns` on the CLI — it *replaces* the config array and pulls in broken `.worktrees/` copies; pass explicit paths instead).
- Persona is "Gem", never "Emma" — do not add Emma-named copy.
- Style ids use spaces, never hyphens (persisted to `profile.stylePreferences.styles` and fed verbatim into search — see `styleCatalog.ts:11-14`).
- Weekly planner = strict/owned-only; free-form chat = wardrobe-first then suggest gaps (labeled). Grounding is shared; the ownership constraint is mode-specific.
- Commit after each task. Branch off `fix/chat-phase1-reliability` (or a fresh `feat/chat-phase2-ontology`); stage files by explicit name — the worktree carries unrelated dirty files.

---

## Current-state findings (verified in code)

- **Three disconnected style vocabularies:** onboarding `styleCatalog.ts` has 15 ids incl. `smart casual`, `professional`, `quiet luxury`, `eclectic`. Chat only recognizes styles via `FIT_OR_STYLE_REGEX` (`utils.ts:140`) — a *fit* regex that omits most of them and has no "quiet luxury". Vision (`visionAnalysisService.ts:85`) hardcodes a *different* list (`formal`, `business`, `athletic`, `modern`).
- **Context asymmetry:** ordinary chat turn (`GeminiChatScreen.tsx:1919`) uses thin `wardrobeContextService.getSummary`; the weekly-plan branch (`:2744`) uses rich `getRichSummary` + `getRichItems`.
- **ID gap:** `RichWardrobeItem` (`wardrobeContextService.ts:26-39`) and `getRichItems` (`:194-207`) carry `name/brand/category/metadata` but **no `id`**. The audit's "exact wardrobe IDs" is unmet even in the planner. Sub-plan B must add IDs before an ownership policy can reference them.
- **Validator:** `validateOutfit` (`outfitValidator.ts:22`) checks slot completeness (top/bottoms/shoes) but does **not** check wardrobe ownership. Chat's "you own X, you'd need Y" needs an ownership check that the strict planner path can also consume.
- **Existing seams to reuse:** `buildIntentSummary` (`intentSummary.ts:19`), `formatSelectedStyleContext` (`GeminiChatScreen.tsx:206`), the `fullContext` array (`:1923`), `fashionGuide.ts` rule retrieval.

---

# SUB-PLAN A: Shared Style Ontology

**Deliverable:** one module every subsystem reads style definitions from; chat + vision recognize all 15 styles incl. "quiet luxury" with aliases.

## File Structure (Sub-plan A)

- Create `src/features/style/styleOntology.ts` — the canonical 15-style data + lookup helpers (`resolveStyleId`, `getStyleDNA`, `formatStyleDNAForPrompt`). New `src/features/style/` dir (styles are cross-cutting, not chat-only).
- Create `src/features/style/__tests__/styleOntology.test.ts`.
- Modify `src/components/onboarding/styleCatalog.ts` — derive labels/ids from the ontology (single source of truth) without changing the persisted ids or the image `require`s.
- Modify `src/features/chat/utils.ts:196` (`resolveShoppingSearchIntent` / `hasEnoughShoppingSpecificity`) — add a style signal via `resolveStyleId` so "quiet luxury blazer" counts style specificity.
- Modify `src/services/visionAnalysisService.ts:85` — replace the hardcoded styles array with the ontology id list.

---

### Task A1: Create the style ontology module

**Files:**
- Create: `src/features/style/styleOntology.ts`
- Test: `src/features/style/__tests__/styleOntology.test.ts`

**Interfaces:**
- Produces:
  - `interface StyleDNA { silhouette: string; palette: string; fabrics: string; footwear: string; dressCodeRange: string; commonMistakes: string; }`
  - `interface StyleEntry { id: string; label: string; description: string; aliases: string[]; dna: StyleDNA; }`
  - `const STYLE_ONTOLOGY: StyleEntry[]` (15 entries, ids identical to `styleCatalog.ts`)
  - `function resolveStyleId(text: string): string | null` — case-insensitive match of id/label/alias as a whole word within `text`; returns canonical id or null.
  - `function getStyleDNA(id: string): StyleDNA | null`
  - `function formatStyleDNAForPrompt(id: string): string | null` — compact prompt line.

- [ ] **Step 1: Write the failing test**

```typescript
// src/features/style/__tests__/styleOntology.test.ts
import { STYLE_ONTOLOGY, resolveStyleId, getStyleDNA, formatStyleDNAForPrompt } from '../styleOntology';

describe('styleOntology', () => {
  it('covers the 15 onboarding styles by id', () => {
    const ids = STYLE_ONTOLOGY.map(s => s.id);
    expect(ids).toEqual(expect.arrayContaining([
      'casual', 'smart casual', 'streetwear', 'minimalist', 'classic',
      'athleisure', 'professional', 'preppy', 'vintage', 'bohemian',
      'edgy', 'romantic', 'glamorous', 'quiet luxury', 'eclectic',
    ]));
    expect(ids).toHaveLength(15);
  });

  it('resolves canonical id from label and aliases, case-insensitively', () => {
    expect(resolveStyleId('I want a quiet luxury dinner outfit')).toBe('quiet luxury');
    expect(resolveStyleId('something understated luxury')).toBe('quiet luxury'); // alias
    expect(resolveStyleId('Smart Casual please')).toBe('smart casual');
    expect(resolveStyleId('just casual')).toBe('casual');
  });

  it('does not match a style substring inside an unrelated word', () => {
    // "classical" must not resolve to "classic"
    expect(resolveStyleId('classical music vibes')).toBeNull();
  });

  it('returns null when no style is present', () => {
    expect(resolveStyleId('find me some shoes')).toBeNull();
  });

  it('returns style DNA and a prompt line for a known id', () => {
    const dna = getStyleDNA('quiet luxury');
    expect(dna?.palette).toMatch(/\w+/);
    expect(formatStyleDNAForPrompt('quiet luxury')).toMatch(/quiet luxury/i);
    expect(getStyleDNA('not-a-style')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/features/style/__tests__/styleOntology.test.ts`
Expected: FAIL — `Cannot find module '../styleOntology'`.

- [ ] **Step 3: Write minimal implementation**

Create `src/features/style/styleOntology.ts` with the 15 entries. Ids MUST match `styleCatalog.ts` exactly. Provide 1–4 aliases per style (at least `quiet luxury` → `understated luxury`, `stealth wealth`, `old money`; `smart casual` → `business casual`, `elevated casual`; `athleisure` → `sporty`, `activewear`; `professional` → `business`, `workwear`; `glamorous` → `glam`, `dressy`). Write concise DNA strings (silhouette/palette/fabrics/footwear/dressCodeRange/commonMistakes) per style.

```typescript
// src/features/style/styleOntology.ts
export interface StyleDNA {
  silhouette: string;
  palette: string;
  fabrics: string;
  footwear: string;
  dressCodeRange: string;
  commonMistakes: string;
}

export interface StyleEntry {
  id: string;
  label: string;
  description: string;
  aliases: string[];
  dna: StyleDNA;
}

export const STYLE_ONTOLOGY: StyleEntry[] = [
  {
    id: 'quiet luxury',
    label: 'Quiet Luxury',
    description: 'Understated, refined, quality-first pieces.',
    aliases: ['understated luxury', 'stealth wealth', 'old money', 'luxury'],
    dna: {
      silhouette: 'relaxed but tailored; nothing tight or flashy',
      palette: 'neutral — camel, ivory, grey, navy, black; low contrast',
      fabrics: 'wool, cashmere, silk, fine cotton; visible quality over logos',
      footwear: 'leather loafers, clean minimal sneakers, suede boots',
      dressCodeRange: 'smart casual to business casual',
      commonMistakes: 'avoid logos, tight/glam cuts, high-contrast or neon color',
    },
  },
  // ... 14 more entries, ids matching styleCatalog.ts. Full DNA per style.
];

const byId = new Map(STYLE_ONTOLOGY.map(s => [s.id, s]));

// Longest terms first so "smart casual" wins over "casual"; whole-word match.
const RESOLVE_TERMS: Array<{ id: string; term: string }> = STYLE_ONTOLOGY
  .flatMap(s => [s.id, s.label, ...s.aliases].map(term => ({ id: s.id, term: term.toLowerCase() })))
  .sort((a, b) => b.term.length - a.term.length);

export function resolveStyleId(text: string): string | null {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ')} `;
  for (const { id, term } of RESOLVE_TERMS) {
    if (hay.includes(` ${term} `)) return id;
  }
  return null;
}

export function getStyleDNA(id: string): StyleDNA | null {
  return byId.get(id)?.dna ?? null;
}

export function formatStyleDNAForPrompt(id: string): string | null {
  const entry = byId.get(id);
  if (!entry) return null;
  const d = entry.dna;
  return `${entry.label} style DNA — silhouette: ${d.silhouette}; palette: ${d.palette}; fabrics: ${d.fabrics}; footwear: ${d.footwear}; dress code: ${d.dressCodeRange}; avoid: ${d.commonMistakes}.`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/features/style/__tests__/styleOntology.test.ts`
Expected: PASS (5 tests). If "classical → classic" fails, confirm the whole-word space-padding match is used (not `includes` on raw text).

- [ ] **Step 5: Commit**

```bash
git add src/features/style/styleOntology.ts src/features/style/__tests__/styleOntology.test.ts
git commit -m "feat(style): shared 15-style ontology with aliases and style DNA"
```

---

### Task A2: Derive onboarding catalog from the ontology

**Files:**
- Modify: `src/components/onboarding/styleCatalog.ts`
- Test: `src/components/onboarding/__tests__/styleCatalog.test.ts` (extend existing)

**Interfaces:**
- Consumes: `STYLE_ONTOLOGY` from Task A1.
- Produces: unchanged `onboardingStyles` export shape (`id/label/description/maleImage/femaleImage`), same ids/order.

- [ ] **Step 1: Write the failing test** — assert catalog ids equal ontology ids in the same order, and each entry still has both images.

```typescript
// add to src/components/onboarding/__tests__/styleCatalog.test.ts
import { onboardingStyles } from '../styleCatalog';
import { STYLE_ONTOLOGY } from '../../../features/style/styleOntology';

it('stays in sync with the shared style ontology', () => {
  expect(onboardingStyles.map(s => s.id)).toEqual(STYLE_ONTOLOGY.map(s => s.id));
  onboardingStyles.forEach(s => {
    expect(s.maleImage).toBeDefined();
    expect(s.femaleImage).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: FAIL if order/labels drift (they currently match, so this may pass — if it passes immediately, tighten the test to also compare labels: `expect(onboardingStyles.map(s=>s.label)).toEqual(STYLE_ONTOLOGY.map(s=>s.label))`, which WILL fail until step 3 derives labels).

- [ ] **Step 3: Write minimal implementation** — keep the image `require`s in a local `id → {maleImage, femaleImage}` map, and build `onboardingStyles` by mapping over `STYLE_ONTOLOGY` (label/description from ontology, images from the map). Do not change ids.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/onboarding/styleCatalog.ts src/components/onboarding/__tests__/styleCatalog.test.ts
git commit -m "refactor(onboarding): derive style catalog from shared ontology"
```

---

### Task A3: Add a style signal to chat shopping-intent specificity

**Files:**
- Modify: `src/features/chat/utils.ts` (`hasEnoughShoppingSpecificity` ~`:181`)
- Test: `src/features/chat/__tests__/luxuryBudgetSignal.test.ts` (extend) or new `styleSignal.test.ts`

**Interfaces:**
- Consumes: `resolveStyleId` from Task A1.

- [ ] **Step 1: Write the failing test**

```typescript
// src/features/chat/__tests__/styleSignal.test.ts
import { resolveShoppingSearchIntent } from '../utils';

it('counts a recognized style as a specificity signal', () => {
  // style (quiet luxury) + occasion (dinner) = two signals → search.
  expect(resolveShoppingSearchIntent('find me a quiet luxury blazer for dinner').action).toBe('search');
});

it('a style alone is one signal → clarify', () => {
  expect(resolveShoppingSearchIntent('find me a quiet luxury blazer').action).toBe('clarify');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/features/chat/__tests__/styleSignal.test.ts`
Expected: FAIL on the first case (`clarify` instead of `search`) — style isn't counted yet.

- [ ] **Step 3: Write minimal implementation** — in `hasEnoughShoppingSpecificity`, add `resolveStyleId(query) !== null` as a fifth signal in the `signals` array. Import `resolveStyleId`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/features/chat/__tests__/styleSignal.test.ts src/features/chat/__tests__/shoppingClarification.test.ts src/features/chat/__tests__/luxuryBudgetSignal.test.ts`
Expected: PASS (no regression in the existing 47 clarification tests).

- [ ] **Step 5: Commit**

```bash
git add src/features/chat/utils.ts src/features/chat/__tests__/styleSignal.test.ts
git commit -m "feat(chat): recognize ontology styles as a shopping specificity signal"
```

---

### Task A4: Route vision style taxonomy through the ontology

**Files:**
- Modify: `src/services/visionAnalysisService.ts:85`
- Test: `src/services/__tests__/visionStyleTaxonomy.test.ts` (new, pure assertion on the prompt-embedded list)

**Interfaces:**
- Consumes: `STYLE_ONTOLOGY` from Task A1.

- [ ] **Step 1: Write the failing test** — extract the styles list the prompt advertises and assert it equals the ontology ids. (If the list is inline in a template string, refactor it to a named `const VISION_STYLE_IDS = STYLE_ONTOLOGY.map(s => s.id)` and export it for the test.)

```typescript
// src/services/__tests__/visionStyleTaxonomy.test.ts
import { VISION_STYLE_IDS } from '../visionAnalysisService';
import { STYLE_ONTOLOGY } from '../../features/style/styleOntology';

it('vision advertises exactly the ontology styles', () => {
  expect(VISION_STYLE_IDS).toEqual(STYLE_ONTOLOGY.map(s => s.id));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/services/__tests__/visionStyleTaxonomy.test.ts`
Expected: FAIL — `VISION_STYLE_IDS` not exported / mismatched list.

- [ ] **Step 3: Write minimal implementation** — export `VISION_STYLE_IDS = STYLE_ONTOLOGY.map(s => s.id)`; interpolate `${VISION_STYLE_IDS.join('", "')}` into the vision prompt's `"styles": [...]` line (replacing the hardcoded `formal/business/athletic/modern` set). Leave the rest of the prompt untouched.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/services/__tests__/visionStyleTaxonomy.test.ts src/services/__tests__/visionProxyFailure.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/visionAnalysisService.ts src/services/__tests__/visionStyleTaxonomy.test.ts
git commit -m "feat(vision): align style taxonomy with shared ontology"
```

---

### Sub-plan A verification gate

- [ ] Run: `npx jest src/features/style src/features/chat/__tests__ src/components/onboarding/__tests__ src/services/__tests__/visionStyleTaxonomy.test.ts src/services/__tests__/visionProxyFailure.test.ts` → all pass.
- [ ] Run: `npx tsc --noEmit` → no new errors in the five touched files.

---

# SUB-PLAN B: Mode-Aware Wardrobe Context Assembler

**Deliverable:** every chat turn gets rich wardrobe grounding (with item IDs); an `ownershipPolicy` keeps the planner strict (owned-only) and chat wardrobe-first-then-suggest.

**Depends on:** Sub-plan A (style DNA is injected by the assembler).

## Investigation corrections (verified in code before expanding B)

- **`OutfitItem` already carries ownership** (`planner/types.ts:15-33`): `source: 'wardrobe' | 'suggestion'`, `wardrobeItemId`, `ownershipSource`. `enrichOutfitItems` (`enrichPlanItems.ts:142-166`) already downgrades an unmatched wardrobe claim to `source: 'suggestion'` and sets `wardrobeItemId` on a match. **The owned/suggested split already exists** — so the originally-planned `validateOwnership` is redundant. B2 is dropped.
- **`getRichItems` returns items WITHOUT ids** (`wardrobeContextService.ts:194`). But `formatRichSummary` (the prompt string) is what the model reads, and it lists items by name only. To let chat reference exact owned pieces, the *summary string* should carry a short id tag. B1 adds `id` to `RichWardrobeItem` and includes it in the rich summary line.
- **The ordinary chat turn** (`GeminiChatScreen.tsx:1919`) uses thin `getSummary`. The **weekly-plan branch** (`:2742-2746`) already fetches `getRichItems`/`getRichSummary`. B4 brings the ordinary turn up to rich grounding + the assembler directive.
- The assembler is a **pure prompt-string builder** — no ownership *enforcement* needed there (enrichment already enforces). It supplies grounding + a mode directive that steers the model.

## File Structure (Sub-plan B, corrected)

- Modify `src/services/wardrobeContextService.ts` — add `id` to `RichWardrobeItem`, map it in `getRichItems`, include a compact `#id` tag in `formatRichSummary` lines.
- Create `src/features/chat/fashionContextDirective.ts` — `buildOwnershipDirective(mode: 'chat' | 'planner'): string`. Tiny, pure, the mode-specific rule text.
- Create `src/features/chat/__tests__/fashionContextDirective.test.ts`.
- Modify `src/features/chat/GeminiChatScreen.tsx:~1919` — ordinary chat turn fetches `getRichSummary` (rich, with ids) instead of thin `getSummary`, and appends `buildOwnershipDirective('chat')` to `fullContext`.
- Modify `src/services/structuredWeeklyPlannerService.ts` `buildDayContext` (`:107`) — append `buildOwnershipDirective('planner')` so the planner's owned-only rule is explicit and shares the same source of truth.

### Task B1: Add item ids to rich wardrobe context

**Files:**
- Modify: `src/services/wardrobeContextService.ts` (`RichWardrobeItem` `:26`, `getRichItems` `:194`, `formatRichSummary` `:91`)
- Test: `src/services/__tests__/wardrobeContextService.test.ts` (extend)

**Interfaces:**
- Produces: `RichWardrobeItem` gains `id: string`; `formatRichSummary` output includes a `#<shortid>` tag per item so the model can cite exact owned pieces.

- [ ] **Step 1: Write the failing test** — assert `getRichItems` items each have a non-empty `id`, and `formatRichSummary` output contains a `#` id tag for a known item. (Follow the existing test's supabase/service mock pattern in that file — read it first.)

```typescript
// add to src/services/__tests__/wardrobeContextService.test.ts
it('includes item ids in rich items and the rich summary', async () => {
  // ...arrange one wardrobe item with id 'abc12345' via the existing mock...
  const items = await wardrobeContextService.getRichItems('user-1');
  expect(items[0].id).toBe('abc12345');
  const summary = formatRichSummary(mockSavedItems, {});
  expect(summary).toMatch(/#abc12345|#abc123/); // short id tag present
});
```

- [ ] **Step 2: Run test to verify it fails** — `npx jest src/services/__tests__/wardrobeContextService.test.ts` → FAIL (`id` undefined / no `#` tag).

- [ ] **Step 3: Write minimal implementation**
  - Add `id: string;` to `RichWardrobeItem` (`:26`).
  - In `getRichItems` map (`:194`), add `id: item.id,`.
  - In `formatRichSummary`, append a short id tag to each item line, e.g. change the item label build to include ` #${item.id.slice(0, 8)}`. Keep it compact.

- [ ] **Step 4: Run test to verify it passes** — same command → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/wardrobeContextService.ts src/services/__tests__/wardrobeContextService.test.ts
git commit -m "feat(wardrobe): expose item ids in rich context for exact referencing"
```

### Task B2: Mode-aware ownership directive

**Files:**
- Create: `src/features/chat/fashionContextDirective.ts`
- Test: `src/features/chat/__tests__/fashionContextDirective.test.ts`

**Interfaces:**
- Produces: `function buildOwnershipDirective(mode: 'chat' | 'planner'): string`.

- [ ] **Step 1: Write the failing test**

```typescript
import { buildOwnershipDirective } from '../fashionContextDirective';

describe('buildOwnershipDirective', () => {
  it('chat mode is wardrobe-first then suggest gaps', () => {
    const d = buildOwnershipDirective('chat');
    expect(d).toMatch(/owned/i);
    expect(d).toMatch(/suggest/i);      // may suggest gaps
    expect(d).toMatch(/\[w:/);          // reference owned by [w:...] tag
    expect(d).toMatch(/\[s:/);          // suggestions use [s:...] tag
  });

  it('planner mode is owned-only, no suggestions', () => {
    const d = buildOwnershipDirective('planner');
    expect(d).toMatch(/only.*owned|owned.*only/i);
    expect(d).not.toMatch(/\[s:/);      // planner does not invite suggestions
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx jest src/features/chat/__tests__/fashionContextDirective.test.ts` → FAIL (module missing).

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/features/chat/fashionContextDirective.ts
export function buildOwnershipDirective(mode: 'chat' | 'planner'): string {
  if (mode === 'planner') {
    return [
      'Wardrobe rule: build every outfit using ONLY the items in the user\'s',
      'wardrobe above (reference each by its [w:Name] tag). Do not include or',
      'suggest items the user does not own.',
    ].join(' ');
  }
  return [
    'Wardrobe rule: build from the user\'s owned wardrobe items first, referencing',
    'each by its [w:Name] tag. Only when the wardrobe genuinely lacks a needed',
    'piece, suggest a searchable item with a [s:Description] tag and make clear it',
    'is a suggestion to buy, not something they own.',
  ].join(' ');
}
```

- [ ] **Step 4: Run to verify it passes** — same command → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/chat/fashionContextDirective.ts src/features/chat/__tests__/fashionContextDirective.test.ts
git commit -m "feat(chat): mode-aware wardrobe ownership directive (strict planner, flexible chat)"
```

### Task B3: Inject style DNA into chat context

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (the `fullContext` array `:1923`; intent already available via `intentSnapshot`/`intentSummary`)
- Test: covered indirectly; add a focused unit test on a tiny extracted helper `buildStyleDnaContext(text)` in `src/features/chat/__tests__/`.

**Interfaces:**
- Consumes: `resolveStyleId`, `formatStyleDNAForPrompt` (Sub-plan A).
- Produces: `function buildStyleDnaContext(userText: string): string | null` in a small new `src/features/chat/styleContext.ts`.

- [ ] **Step 1: Write the failing test**

```typescript
// src/features/chat/__tests__/styleContext.test.ts
import { buildStyleDnaContext } from '../styleContext';
it('returns style DNA line when a style is named', () => {
  expect(buildStyleDnaContext('a quiet luxury dinner look')).toMatch(/quiet luxury style DNA/i);
});
it('returns null when no style is named', () => {
  expect(buildStyleDnaContext('find me shoes')).toBeNull();
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL (module missing).

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/features/chat/styleContext.ts
import { resolveStyleId, formatStyleDNAForPrompt } from '../style/styleOntology';
export function buildStyleDnaContext(userText: string): string | null {
  const id = resolveStyleId(userText);
  return id ? formatStyleDNAForPrompt(id) : null;
}
```

- [ ] **Step 4: Run to verify it passes** — PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/chat/styleContext.ts src/features/chat/__tests__/styleContext.test.ts
git commit -m "feat(chat): style-DNA context helper from shared ontology"
```

### Task B4: Wire ordinary chat turn to rich grounding + directives

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`:1919` fetch, `:1923` `fullContext` array)

**Interfaces:**
- Consumes: `getRichSummary` (B1), `buildOwnershipDirective` (B2), `buildStyleDnaContext` (B3).

- [ ] **Step 1** — In the ordinary-turn parallel fetch (`:1919-1922`), replace `wardrobeContextService.getSummary(user.id)` with `wardrobeContextService.getRichSummary(user.id, { allowedGenders })` (allowedGenders is already in scope in this callback — confirm; if not, compute as the weekly branch does).

- [ ] **Step 2** — In the `fullContext` array (`:1923`), add two entries: `buildStyleDnaContext(trimmed)` and `buildOwnershipDirective('chat')`. Keep them after `intentSummary` and before `wardrobeSummary` so precedence reads request → style DNA → directive → wardrobe.

- [ ] **Step 3: Regression gate** — no new unit test for the 4,900-line component; run `npx jest src/features/chat` and confirm all existing chat suites still pass. Run `npx tsc --noEmit` and confirm no new errors in `GeminiChatScreen.tsx`.

- [ ] **Step 4: Commit**

```bash
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): ground free-form chat in rich wardrobe + style DNA + ownership rule"
```

### Task B5: Make planner ownership rule explicit + shared

**Files:**
- Modify: `src/services/structuredWeeklyPlannerService.ts` (`buildDayContext` `:107`)
- Test: `src/services/__tests__/structuredWeeklyPlannerService.test.ts` (extend)

**Interfaces:**
- Consumes: `buildOwnershipDirective('planner')` (B2).

- [ ] **Step 1: Write the failing test** — assert the day context text produced by the planner contains the owned-only directive substring (e.g. `/only.*owned/i`) and does NOT invite `[s:` suggestions.

- [ ] **Step 2: Run to verify it fails** — FAIL (directive not present yet).

- [ ] **Step 3: Write minimal implementation** — in `buildDayContext`, append `buildOwnershipDirective('planner')` to the returned context string. Import it.

- [ ] **Step 4: Run to verify it passes** — `npx jest src/services/__tests__/structuredWeeklyPlannerService.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/structuredWeeklyPlannerService.ts src/services/__tests__/structuredWeeklyPlannerService.test.ts
git commit -m "feat(planner): make owned-only wardrobe rule explicit via shared directive"
```

### Sub-plan B verification gate
- [ ] `npx jest src/features/chat src/services/__tests__/wardrobeContextService.test.ts src/services/__tests__/structuredWeeklyPlannerService.test.ts` → all pass (pass explicit paths — never `--testPathIgnorePatterns`).
- [ ] `npx tsc --noEmit` → error count ≤ baseline in touched files.
- [ ] Manual device check: free-form "quiet luxury dinner outfit using my wardrobe" references owned items by `[w:...]` and only `[s:...]`-suggests genuine gaps; weekly planner still uses owned items only.

---

## Self-Review

**Spec coverage:** Audit Phase 2 item 1 (shared 15-style ontology w/ aliases + DNA) → A1–A4. Item 2 (intent-aware context assembler with precedence) → B3. User's strictness decision (planner strict, chat wardrobe-first-then-suggest) → B3/B5 `ownershipPolicy`. ID gap I found → B1. Ownership-aware "you own X, need Y" → B2.

**Placeholder scan:** Sub-plan A tasks are fully specified with code. Sub-plan B tasks are outlined at task granularity (interfaces + tests named) but NOT expanded to per-step code — expand B into full steps after A lands and its exact signatures are fixed. This is deliberate: B's assembler signature depends on A's `formatStyleDNAForPrompt` shape being confirmed in-tree.

**Type consistency:** `resolveStyleId`/`getStyleDNA`/`formatStyleDNAForPrompt` names used identically in A3/A4/B3. `RichWardrobeItem` gains `id` in B1 before B2/B3 reference it. `validateOutfit` untouched; `validateOwnership` is additive.

**Known follow-up (not in scope):** the audit's full discriminated response envelope (mode/answer/rationale/ownedItemIds/suggestedItems) is Phase 5; B2 produces the owned/suggested split that envelope will later consume. `GeminiChatScreen.tsx` decomposition is recommended before Phase 5 but not required here.
