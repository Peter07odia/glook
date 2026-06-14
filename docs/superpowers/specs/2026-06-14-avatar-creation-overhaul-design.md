# Avatar Creation Overhaul — Design Spec

**Date:** 2026-06-14
**Branch:** my-current-work
**Status:** Approved design, pending implementation plan

## Problem

Avatar creation is unstable and inconsistent in facial and body resemblance, especially women's figure. The avatar is the **identity root** of the app: the saved avatar becomes the identity reference for every downstream try-on, so resemblance loss at creation compounds everywhere.

Root causes identified in deep dive (see memory `avatar_creation_overhaul.md`):
1. One-shot, single-candidate, **no avatar-vs-source validation** before save.
2. Live camera/library flow forces an interactive 3:4 crop + 0.8 compression, destroying body data before the model sees the user.
3. Source quality analysis is advisory, never surfaced to the user.
4. Prompt forces a silhouette-flattening uniform (white tee + slim black pants) and ignores its gender argument.
5. REST request likely uses a stale config shape (`imageConfig`) so 4K/2:3 may be silently ignored.
6. Front-only generation; side/back photos collected then discarded.
7. Original source photo URL never persisted → no resemblance audit trail.

**Already fixed (Tier 1, live in prod 2026-06-14):** the deprecated model `gemini-3.1-flash-image-preview` (shutdown 2026-06-25) was replaced — `GEMINI_AVATAR_MODEL`, `GEMINI_IMAGE_MODEL`, `GEMINI_MULTI_ITEM_TRYON_MODEL` all now `gemini-3-pro-image`.

## Goals

- Higher and more consistent facial + body resemblance, especially women's figure.
- Avatars that float on a pure-white background matching the try-on canvas.
- A quality floor: never silently save a low-resemblance avatar without at least one retry.
- Auditability: persist source photos, identity score, model, and prompt version.

## Non-goals

- Async job pattern for avatar creation (stays synchronous with a spinner this round; async is a possible follow-up if latency is a problem).
- Automatic face-crop reference (no face-detection lib in project; skipped by decision).
- Hard input-blocking gate (decision: warn only).
- Best-of-N where N>2 (decision: single + retry-on-fail, cap 1 retry).

## Locked Decisions

| Area | Decision |
|---|---|
| Model | `gemini-3-pro-image` (already set; fallback `gemini-3.1-flash-image` via env) |
| Candidate strategy | Single generation + retry-on-fail; cap **1 retry** (max 2 Pro gens + 2 validations); on exhaustion, save the **highest-scoring** attempt (never hard-fail) |
| Identity threshold | Default `0.85`, env-tunable via `GEMINI_AVATAR_IDENTITY_THRESHOLD` |
| Input gate | **Warn only, never block** — surface analysis warning, always allow generation |
| Source photo | **Stop forced crop** (`allowsEditing: false`); no new client image-manipulation dependency |
| Multi-photo | **Include now** — front (required) + side/back (optional) as references; front is the definitive identity + scoring reference |
| Face-crop | **Skip** (Option A) — no auto face-crop, no new dependency |
| Outfit | Body-preserving neutral base layer, gender-specific (see Prompt section) |
| Background | Pure `#FFFFFF` floating look + subtle contact shadow under feet |
| Canvas match | Change try-on canvas display containers from grey (`#f5f5f5`/`#F3F3F3`) to `#FFFFFF` |
| Audit | Persist `original_image_url`(s), identity score, model, `prompt_version`, analysis |

## Architecture & Data Flow

```
CLIENT (VirtualChangingRoomScreen AvatarCreationFlow + PhotoUploadScreen)
  • Camera/library: allowsEditing FALSE (no forced crop)
  • Collect front (required) + side/back (optional)
  • analyze_avatar_source → show WARN banner if weak, NEVER block
  • Upload each photo → Supabase Storage public URLs
  • createAvatar({ frontUrl, sideUrl?, backUrl?, analysis })
        │
        ▼
EDGE FN  gemini-virtual-tryon  op create_avatar  (model gemini-3-pro-image)
  1. Fetch all provided photos → base64 (front = primary identity reference)
  2. Resolve gender (existing resolveAvatarPromptGender)
  3. Build prompt: body-preserving outfit + white bg + multi-ref instructions + prompt_version
  4. callGeminiAPI with generationConfig.responseFormat.image (NEW shape; 4K, 2:3)
  5. Score generated avatar vs FRONT source via performIdentityValidation (reuse)
  6. If score < threshold AND attempts < cap → regenerate; else proceed
  7. Save best attempt: avatar_url + original_image_url(s) + identity score + model
     + prompt_version + analysis into user_avatars
        │
        ▼
CLIENT shows completed avatar; sets primary; matches white canvas
```

### Components touched

- **Edge fn** `supabase/functions/gemini-virtual-tryon/index.ts`
  - `create_avatar` operation: accept optional `sidePhotoUrl`/`backPhotoUrl`; build multi-image parts; add scoring + retry loop; switch REST config to `responseFormat.image`; persist `original_image_url`(s), score, `prompt_version`.
  - `buildAvatarPrompt`: new outfit + white background + fidelity clause + multi-ref instructions + version tag.
  - Reuse `performIdentityValidation` pointed at the source front photo.
- **Edge fn helpers** `avatar-analysis.ts`
  - `getAvatarBaseClothingInstruction(gender)`: implement gender-specific body-preserving outfit (currently ignores the arg).
- **REST shape**: `callGeminiAPI` image-config block → `generationConfig.responseFormat.image.{aspectRatio,imageSize}`. **Must be confirmed by a live API probe before relying on it** (see Open Risk).
- **Client service** `src/services/virtualTryOnService.ts` + `src/lib/services/supabaseEdgeFunctionService.ts`
  - `AvatarCreationRequest`/`AvatarCreationParams`: add optional `sideImageUri`/`backImageUri` (and their uploaded URLs).
  - Upload side/back when present; pass URLs to edge fn.
- **Client UI** `src/components/screens/VirtualChangingRoomScreen.tsx`
  - `AvatarCreationFlow` camera/library: `allowsEditing: false`.
  - `handlePhotosUploaded`: pass side/back through (currently discards them).
  - Wire `getAvatarSourceQualityGate` as **warn-only** (display message, never block).
  - Canvas display container styles → `#FFFFFF`.
- **DB**: `user_avatars.original_image_url` (nullable text) **confirmed to exist** and is already read by the client, but the `create_avatar` insert never writes it — populate it with the front source URL. No dedicated side/back columns exist; store side/back URLs inside `enhancement_metadata`.

## Prompt Rewrite

### Outfit (`getAvatarBaseClothingInstruction`, gender-aware)
- **Female:** "fitted dove-gray crew-neck or tank top and matte medium-gray full-length leggings or straight slim pants that follow the body's natural lines."
- **Male:** "fitted dove-gray crew-neck t-shirt and matte medium-gray straight slim full-length pants."
- **Neutral:** gender-agnostic version of the above.
- Shoes: neutral low-profile shoes or barefoot.

### Fidelity clause (added to all)
"Preserve the subject's natural body proportions — bust, waist, hip width, shoulder width, torso length, and leg proportions. Do NOT slim, smooth, beautify, age, de-age, or alter body type, ethnicity, or skin tone. No compression or shapewear effect."

### Background (replaces `#f0f0f0`)
"Pure white #FFFFFF background — no studio wall, no floor seam, no props, no gray backdrop. Full-body subject centered, clean floating try-on-canvas look. Add only a very subtle soft contact shadow directly under the feet for grounding."

### Multi-reference instruction (when side/back present)
"The first image is the definitive face and identity reference. Use the additional view(s) to accurately reconstruct body shape, proportions, and posture."

### Retained
Full-body 2:3; head-to-feet framing; identity-preservation; reconstruct missing body parts if cropped; return image only.

### Versioning
Add a `prompt_version` constant (e.g. `avatar-v2-2026-06-14`) saved into `user_avatars.enhancement_metadata`.

## Error Handling

- Generation failure / blocked: existing edge-fn error mapping (`SOURCE_IMAGE_*`, high-demand 503) unchanged.
- Retry loop: any thrown error inside an attempt ends the loop; if at least one attempt produced an image, save the best; otherwise surface the error as today.
- Identity scoring failure (validator errors / unparseable JSON): treat as score 0 for that attempt; do not crash the avatar flow — fall back to saving the generated image with score recorded as null and a `scoring_failed: true` flag.
- Side/back fetch failure: log and proceed front-only (optional refs must never block the primary path).

## Testing

- Unit (Deno, edge fn): `getAvatarBaseClothingInstruction` returns gender-specific strings; prompt builder includes white-bg + fidelity clause + version; retry loop selects highest-scoring attempt; scoring-failure fallback records null score without throwing.
- Unit (client): `getAvatarSourceQualityGate` wired as warn-only (existing tests already cover the gate logic; add a test that the flow proceeds on `fail-blocked` severity since we never block).
- Manual/device: camera + library no-crop; multi-photo (front+side) avatar; women's figure resemblance eyeball check; white-on-white avatar vs canvas; dim-photo warn banner.

## Open Risk (resolve first in implementation)

**REST config shape.** Code currently sends `generationConfig.imageConfig`; current Google Gemini-3 docs show `generationConfig.responseFormat.image`, and there are open bug reports of `imageConfig.imageSize` being silently ignored (4K → ~1.4K). **First implementation step: a live authenticated API probe** with the project key to confirm which shape `gemini-3-pro-image` honors. Build on the confirmed shape, not docs.

## Rollout

- All changes land on `my-current-work` (kept unmerged, consistent with prior overhauls).
- Local `.env.local` has no model overrides; add `GEMINI_AVATAR_MODEL=gemini-3-pro-image` locally if testing avatars before/after 2026-06-25.
- Cost note: avatars + multi-item try-on now on Pro (~2x/image); retry-on-fail adds a 2nd Pro gen only when the 1st scores below threshold.
