# Try-On Dual-Reference Plan: Flat-Lay + On-Model Together

**Status:** Proposed (not implemented)
**Date:** 2026-06-27
**Goal:** Improve try-on fit, drape, length, and silhouette accuracy by sending Gemini *both* the flat-lay (pattern/color source of truth) and the original on-model image (fit/drape reference) for a garment, instead of picking one.

---

## Problem

Today the pipeline sends exactly one image per garment and discards the other. The choice is made in `VirtualChangingRoomScreen.tsx:2140-2142`:

```ts
const inputSource = hasFlatLay ? 'flat_lay' : 'original';
const resolvedImageUrl = hasFlatLay ? flatLayUrl : (originalImage || ...);
```

When a flat-lay exists, the clean on-model product photo (the best available fit reference) is thrown away. The edge function then instructs Gemini to *cut the garment out and ignore everything else* (`tryon-helpers.ts:514`), so it re-drapes the garment from scratch — causing the fit/length/pose drift the user observed (swirl maxi dress rendered shorter and looser than the real product shot).

**Both URLs already exist on the record** (`flat_lay_url` + `image_url`/`originalImage`). The second image isn't lost — it's just never sent. This plan is purely additive.

### Storage fact (confirmed): flat-lay conversion is non-destructive

The "everything in the try-on rack is a flat-lay" behavior is a **display preference, not a storage truth**. Flat-lay conversion writes to a *separate* column and never overwrites the original:

- `image_url` / `images[0]` = original on-model photo, preserved as-is (`searchItemToWardrobeService.ts:1054`, `:1231`)
- `flat_lay_url` = converted flat-lay, separate column
- Rack preference is a single line: `const preferredImage = item.flat_lay_url || item.image_url` (`VirtualChangingRoomScreen.tsx:580`)
- The original rides along on the rack item as `originalImage: item.image_url` (`VirtualChangingRoomScreen.tsx:600`)

**Implication:** both images are already in memory on the rack item at try-on time. The plan needs **zero new storage work** — only to stop ignoring the second image.

---

## Design Decision: Conditional, not unconditional

Send both images **only when the original is a clean on-model shot**. Reason:

- For **search items** (the user's screenshot case), the original IS a clean studio on-model photo → ideal fit reference.
- For **messy user wardrobe uploads** (garment on a bed, wrinkled, partial), the original would *hurt* fit reference quality and add cost/risk for no gain.

Gate signal already exists: `VisionAnalysisResult.photoStyle === 'on_model'` (`src/types/vision.ts:76`), detected by vision analysis and persisted via `itemCategorizationService.ts:264`.

**Why the gate matters MORE now:** because flat-lay conversion runs on *both* search items and user uploads, **every** rack item now has a flat-lay. That means the naive "send the original whenever a flat-lay exists" rule would attach the original as a fit reference for user uploads too — where `image_url` may be a garment on a hanger/bed, a *bad* fit reference. The `photoStyle === 'on_model'` check is what keeps dual-reference scoped to clean studio shots (search items).

**Two gate conditions (both required):**
1. `photoStyle === 'on_model'` (with `photoStyleConfidence` ≥ ~0.6) — the original is a usable fit reference.
2. `flat_lay_url !== image_url` — there must be a *distinct* second image. Some records reuse the original as the flat-lay (`reusedOriginalImage` path, `searchItemToWardrobeService.ts:724`); in that case the two URLs are identical and there is no second image to send.

**Fallback behavior:** when either condition fails, behavior is identical to today (single image). Worst case = "no better than now," never worse.

---

## Data Path (traced, for reference)

```
VirtualChangingRoomScreen.tsx (selectedItems build, ~line 2136)
  → virtualTryOnService.startVirtualTryOn (clothingItems[], line 580)
    → supabase.functions.invoke('gemini-virtual-tryon') payload map (line 683)
      → index.ts garment prep loop (line 1022) → createImagePart per garment
        → buildTryOnPrompt (tryon-helpers.ts:472) → callGeminiAPI (index.ts:1069)
```

A garment currently becomes **one** image part. Dual-reference makes it **two** image parts with distinct roles. That ripple is the core of the work.

---

## Implementation Phases

### Phase 1 — Type & schema plumbing (carry the second image)

Each garment needs an optional second reference image + its role.

1. **`tryon-helpers.ts` — `TryOnGarmentInput`** (line 3): add
   ```ts
   referenceImageUrl?: string | null;   // on-model fit reference
   referenceRole?: 'fit_reference' | null;
   ```

2. **`virtualTryOnService.ts` — `ClothingItem`** (line 42): add the same two optional fields.

3. **`virtualTryOnService.ts` — payload map** (line 709): pass `referenceImageUrl` / `referenceRole` through to the edge function body alongside the existing `imageUrl`.

4. **`index.ts` — garment prep loop** (line 1022): when `referenceImageUrl` is present, fetch+encode it as a *second* `createImagePart` and attach to the prepared garment. Reuse the existing `urlToBase64` + `checkFetchedImageResponse` path so a stale reference URL fails safe (skip the reference, keep the primary) rather than 500-ing the whole try-on.

**Risk note:** `urlToBase64` already guards against 404/non-image bodies (`variation_500_root_cause` memory). For the *reference* image specifically, a fetch failure must be **non-fatal** — degrade to single-image, log, continue.

### Phase 2 — Prompt: tell Gemini which image is which

This is where quality is won or lost. In `buildTryOnPrompt` (`tryon-helpers.ts:472`) and the per-garment role lines (`garmentRoleLines`, line 505):

- Primary (flat-lay) keeps today's wording: *"garment source of truth; remove background/mannequin/model; use only the garment."*
- Reference (on-model) gets a **new, distinct** role line, e.g.:
  > "The Nth image shows this same garment worn on a model. Use it ONLY as a fit reference: match the garment's length, drape, how it follows the body, hem break, and silhouette. Do NOT copy the model's face, body shape, skin tone, pose, hair, or background from this image — those come from the first image."

The "do not copy the model" clause is **mandatory** — without it, the source model's body/identity bleeds into the avatar.

- Update `ordinalLabel` / image-numbering so the reference image gets the correct ordinal (it's an extra image in the sequence).
- The reference image should NOT be treated as a same-category replacement garment — exclude it from the layer-order / replacement logic. It's a hint, not a garment to apply.

### Phase 3 — Client gate (decide when to send both)

In `VirtualChangingRoomScreen.tsx` `selectedItems` build (~line 2136):

- Keep `resolvedImageUrl` selection as-is (flat-lay primary when available).
- **Additionally**, when `hasFlatLay === true` AND the original image's `photoStyle === 'on_model'` (with reasonable `photoStyleConfidence`, e.g. ≥ 0.6), set:
  ```ts
  referenceImageUrl = item.originalImage || item.image_url;
  referenceRole = 'fit_reference';
  ```
- Both URLs must pass through `searchItemToWardrobeService.ensureTryOnImageUrl` (same as primary today) so the reference is a stable, fetchable URL.
- If `photoStyle` is unknown/absent (older records), default to **not** sending the reference — conservative.

---

## Trade-offs (honest)

1. **Cost & latency.** Each eligible garment sends 2 images instead of 1. A 3-item outfit could go from ~4 images → ~7 images in the Gemini call. Real money, a few extra seconds. Mitigation: the gate limits this to on-model cases; consider capping reference images per request.

2. **Identity bleed (main quality risk).** The on-model image contains a different person. Mitigated by the explicit "do not copy the model" prompt clause + existing `performIdentityValidation` gate for user avatars (`index.ts`, identity lock). **This is the #1 thing to watch in testing.**

3. **Stale reference URL.** Must degrade gracefully to single-image (Phase 1 risk note), never fail the whole try-on.

4. **`photoStyle` coverage.** Records categorized before `photoStyle` existed won't have it → they fall back to single-image. Acceptable; no regression.

---

## Validation / Test Plan

- **Unit (`tryon-helpers.test.ts`):** prompt-building with a reference image present — assert (a) the reference role line is emitted, (b) ordinals are correct, (c) the reference is excluded from replacement/layer logic.
- **Unit:** gate logic — `photoStyle: 'on_model'` + flat-lay present → reference attached; flat-lay absent OR `photoStyle !== 'on_model'` → no reference.
- **Edge (`index.ts`):** reference fetch failure → single-image fallback, no throw.
- **Manual (device):** the exact screenshot case (Fashion Nova swirl maxi). Compare dress length/drape vs. today. Then a user-avatar run to watch for identity drift.
- `npx tsc --noEmit` + `npm test`.

---

## Rollout

- Behind the existing flow; no migration required (fields are optional, both URLs already stored).
- Suggest a feature flag or metadata toggle so dual-reference can be disabled fast if identity bleed shows up in production.
- Log `referenceImageUsed: true/false` in try-on metadata for measurement.

---

## Files touched (summary)

| File | Change |
|------|--------|
| `supabase/functions/gemini-virtual-tryon/tryon-helpers.ts` | `TryOnGarmentInput` fields; reference role line + ordinal/layer handling in `buildTryOnPrompt` |
| `supabase/functions/gemini-virtual-tryon/index.ts` | Garment prep loop: fetch/encode reference image, non-fatal fallback |
| `src/services/virtualTryOnService.ts` | `ClothingItem` fields; pass reference through payload map |
| `src/components/screens/VirtualChangingRoomScreen.tsx` | `selectedItems` gate: attach reference when on-model + flat-lay both present |
| `tryon-helpers.test.ts` | Prompt + gate unit coverage |
