# Planner Styling Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Weekly outfits that look styled, not just valid. The planner judges whole looks using the mix-and-match system in the user's research (base + interest + third piece + bridge) and works from accurate item tags.

**Why:** The user's first real weeks passed every hard rule but looked random or mismatched. The research (`~/Downloads/Wardrobe Planner Mix-and-Match Research.html`, 13 Nov 2026) and the Codex review agree on the cause: the scorer judges practical suitability (dressiness, weather, rotation) but barely judges visual coordination, and the coat and bag are bolted on after the outfit is chosen.

**Architecture:** Extends the existing engine in `src/features/stylist/`. Step 1 adds the item facts the style rules need. Step 2 replaces soft scoring with whole-outfit style rules and one recipe per day. Step 3 changes the preview and actions. Step 4 adds the user's rated outfits as the measure. The hard rules and the independent auditor stay unchanged.

**Spec:** this plan, `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (hard rules), and the research document above (style rules).

## Global Constraints

- Tests: `CI=true npx jest <paths> --runInBand --forceExit`; `npx tsc --noEmit -p .` stays at 0.
- Stage only touched files; commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never fetch or store real user data in fixtures. Model calls go through the `gemini-chat` proxy with a `purpose` label.
- The hard-rule gate stays at 0 violations with truth attributes.
- Research guardrail: rules and formulas only. No scraped images, and no creator names in the app.
- New model output fields are optional. Missing or garbage values fall back to heuristics, so nothing breaks for untagged items.

## Review Focus

- An item with no new style fields (older or untagged): the planner behaves as it does today.
- A jacket filed as `outfit_set` must not be planned as a complete outfit on its own.
- Re-tagging must not wipe user overrides (dressiness, warmth, gender, colours).
- Re-tagging cost is bounded: each item is sent at most once per tag version.

---

## Step 1: Item facts the style rules need

### Task 1.1: Style fields on stylist attributes

**Files:** `src/features/stylist/types.ts`, `src/features/stylist/attributes/resolve.ts`, `src/features/stylist/attributes/heuristics.ts`, tests.

Add these optional fields to `StylistAttributes`, the model normaliser and the heuristics:

| Field | Values | Heuristic fallback |
|---|---|---|
| `silhouette` | `fitted` \| `regular` \| `relaxed` \| `oversized` | words: fitted, bodycon, skinny, slim, corset → fitted; wide-leg, relaxed, loose, flowy, slouchy → relaxed; oversized, boyfriend → oversized; else `regular` |
| `length` | `cropped` \| `regular` \| `long` | crop → cropped; maxi, midi, long, trench, coat → long; else `regular` |
| `texture` | `knit` \| `denim` \| `leather` \| `suede` \| `silk_satin` \| `cotton` \| `wool_tailored` \| `sheer_lace` \| `technical` \| `sequin_embellished` \| `fur_shearling` \| `other` | from materials and name words |
| `visualWeight` | `light` \| `medium` \| `heavy` (mainly footwear and bags) | sandal, flat, slingback, pump, kitten → light; sneaker, loafer → medium; boot, combat, platform, chunky → heavy |
| `metal` | `gold` \| `silver` \| `mixed` \| `none` | colour and accent words: gold, brass → gold; silver, chrome, gunmetal, pewter → silver |
| `role` | `base` \| `statement` \| `layer` | outerwear, blazer, cardigan → layer; `statement` true → statement; else base |

- `normalizeModelStylist` accepts only these exact values.
- Resolution order is the same as today: override, then model, then heuristic.
- Tests: one heuristic case per row, and garbage model values dropped.

### Task 1.2: Treat trend colours as neutrals

**Files:** `src/features/stylist/attributes/color.ts`, tests.

- `isNeutralColor` returns true for chocolate, espresso, burgundy, oxblood, wine, camel, cream, taupe, olive, and leopard or animal print.
- Tests pin each of these. Existing neutral and non-neutral cases are unchanged except for these additions.

### Task 1.3: Category sanity for mis-filed sets

**Files:** `src/features/chat/categoryInference.ts` (`wardrobeItemCategory`), tests.

- An item stored as `outfit_set` whose name or detected sub-category is a single garment is treated as that garment.
  - Single-garment words: jacket, coat, blazer, trench, bomber, cardigan, vest → `outerwear`; jeans, skirt, trousers, pants → `bottoms`; shirt, top, blouse → `tops`.
  - It stays a set only when the name or sub-category says set, co-ord, two-piece, conjunto, matching, suit, tracksuit, or joins two garments with "and" or "&".
- A user's category override always wins.
- Tests:
  - "Blue Patbo Fitted Embellished Denim Jacket" stored as `outfit_set` resolves to outerwear.
  - "Strapless Eyelet Top & Wide Leg Pants Set" stays `outfit_set`.
  - "White Relaxed Synthetic Blend Cropped Zip-up Jacket" resolves to outerwear.

### Task 1.4: Ask the model for the new fields and re-tag once

**Files:** `src/features/stylist/attributes/visionStylist.ts` (prompt block and schema), `src/services/stylistBackfillService.ts`, tests.

- Add the six fields to `STYLIST_VISION_SCHEMA`, the vision prompt block and the backfill prompt, with one-line meanings.
- Add `stylistVersion: 2` to stored stylist data.
  - `needsBackfill` is true when `stylist` is missing or its `stylistVersion` is below 2.
  - The attempted-items storage key moves to `gem_stylist_backfill_attempted_v2`, so every item is sent once more.
- When saving, merge the new model fields into the existing `stylist` object. Never touch `attribute_overrides`.
- Raise the per-visit cap from 3 to 5 batches (100 items), so a typical wardrobe re-tags in one visit. At the earlier estimate this costs about $0.03 per 100 items.
- Tests:
  - a version-1 item is re-sent; a version-2 item is not
  - merge keeps the old fields and user overrides
  - the new fields are validated

### Task 1.5: Verify on realistic data

- Extend `multiOccasionWardrobe.ts` fixture items with plausible new fields, and assert that resolution fills every field for every item, using a heuristic where needed.
- Report the field coverage in the task report.

---

## Step 2: Whole-outfit style judgement

### Task 2.1: Style rules as scored terms

`src/features/stylist/engine/styleRules.ts`: pure functions scoring a complete `Outfit` (core, footwear, outerwear, bag). Each returns `{ points, note? }`:

- **Palette:** at most 1 primary neutral + 1 secondary neutral + 2–3 accents.
- **One statement:** exactly one statement piece, or none when the look is tonal.
- **Proportion:** a fitted piece paired with a relaxed or oversized piece, or a cropped top with a long bottom. Relaxed with relaxed is allowed only under a long layer.
- **Texture:** at most 3 textures; a hero print must sit with solids.
- **Shoe weight:** heavy shoes with wide or long bottoms or chunky knits; light shoes with dresses, skirts and slim cuts.
- **Metal:** one metal family across bag, shoes and jewellery.
- **Bridge:** the bag or shoes repeat a colour family, metal or texture already in the outfit. Strongest weight.

Each term has unit tests.

### Task 2.2: Recipes for variety

`src/features/stylist/engine/recipes.ts`: about 8 recipes from the research, each defined by item roles (no creator names):

- tonal monochrome
- blazer with denim or wide-leg
- tank or tee with a colour-pop bottom
- trench over a dress
- knit with a leather or satin skirt
- silk with tailored trousers
- co-ord set
- statement coat as the outfit

Candidates are tagged with the recipe they satisfy. Week assignment prefers a different recipe each day.

### Task 2.3: Assemble the whole outfit before scoring

- `generateCandidates` includes outerwear and bag options in the candidate, scored together with the style rules.
- `finishOutfit` only fills gaps.
- The rationale uses the style-rule notes, for example: "The suede bag repeats the warm tone of the knit."

### Task 2.4: Sensible repeats

- Maximum uses per week by category: tops 2, bottoms 3, dresses and sets 2, outerwear unlimited.
- Rotation stays a hard rule. The auditor's rotation rule is updated with the same per-category limits, which the user approved through this plan.

### Task 2.5: Measurement

- Add a style eval to the multi-occasion week, plus a "styled vs random" fixture pair: a curated coordinated look must outscore a valid but random look.
- Print the week.

---

## Step 3: Preview and actions

- Day card shows every piece at once: grid or stacked collage, no swiping.
- Empty calendar day shows a "Plan this day" button that calls `planDay`.
- "Keep this piece, try another look": regenerate a day with chosen items kept (`mustIncludeItemIds`).
- Saved days also get "Try another look".
- Calendar header counts only the days of the visible week or month.

## Step 4: The user's taste baseline

- A small "Rate looks" flow: show 20–30 generated looks from the user's own wardrobe; thumbs plus one-tap reasons.
- Store the ratings, and add an eval that reports how often the scorer ranks liked looks above disliked ones.
- Use the reasons to tune term weights.
