# Image-Aware Fashion Video Generation

**Date:** 2026-06-29
**Status:** Approved design, awaiting written-spec review
**Branch:** my-current-work

## Problem

The active Bring to Life flow sends a try-on image and a dynamically assembled prompt to
Google Veo. The prompt varies by gender, scene, and variation metadata, but it does not
inspect the selected image's actual stance, framing, footwear, or garment structure before
choosing movement and camera direction.

This allows unsafe combinations such as asking a person with crossed legs and heels to walk
or rotate 360 degrees. The current prompt also combines several subject actions and camera
techniques in one eight-second clip, increasing the chance of distorted limbs, sliding feet,
garment changes, weak framing, and identity drift.

The current app already uses `veo-3.1-fast-generate-preview`, but its request omits
`resolution`, so the Gemini API defaults to 720p. The successful Google AI Studio test used
Fast at 1080p, 9:16, 8 seconds, 24 fps, and one result.

## Approved Product Decision

- Production model: `veo-3.1-fast-generate-preview`.
- Output: 1080p, 9:16, 8 seconds, one result; Veo fixes output at 24 fps.
- Veo Standard is not used because the user's matched test showed no latency advantage and
  materially higher cost.
- Veo Lite is retained only as a testing or future economy option, not an automatic fallback.
- Different source images receive different safe video directions through image-aware preset
  selection.
- The current one-video-per-result behavior remains in scope. Multiple saved videos or a
  same-image Regenerate gallery require a separate storage design and are a follow-up.

At current Gemini API pricing, an eight-second Fast 1080p generation costs $0.96 before the
small analysis, storage, and delivery costs. Fast 4K would cost $2.40 for the same duration
and is not justified for the app's mobile-first output.

## Goals

- Produce restrained, natural fashion movement appropriate for each source image.
- Use exactly one subject-motion concept and one compatible camera concept per clip.
- Preserve the source identity, body proportions, outfit construction, colors, fit, scene,
  and lighting.
- Match the proven Google AI Studio configuration by explicitly requesting 1080p.
- Keep the existing asynchronous Veo start/check/storage pipeline.
- Store enough analysis and prompt metadata to explain every generated result.
- Degrade safely when image analysis is unavailable or uncertain.

## Non-Goals

- No 360-degree garment reveal from a single source image.
- No multi-shot editing, cuts, close-up inserts, or camera-angle montage in one Veo clip.
- No automatic switching to Veo Standard or Lite after a failed generation.
- No multiple-video gallery or same-image Regenerate workflow in this phase.
- No scene, pose, or garment regeneration before video generation.
- No change to subscription or video-credit pricing in this design.

## Current Active Flow

1. `virtualTryOnService.generateVideoForResult` resolves the selected result or variation
   image.
2. The mobile service derives gender and scene from result metadata.
3. `buildVideoPrompt` deterministically selects gender, scene, motion, camera, and lighting
   phrases.
4. The app calls the `veo-video-generation` Edge Function with the image URL, prompt, 9:16,
   and 8-second duration.
5. The Edge Function downloads the image, submits a `predictLongRunning` request to
   `veo-3.1-fast-generate-preview`, and stores the operation name.
6. The client calls the Edge Function's `check` action until the generated video is uploaded
   and persisted.

The prompt-selection decision currently happens before the image is visually analyzed. The
proposed design moves that decision to the server next to the Veo request.

## Design

### 1. Server-side video director

The `veo-video-generation` Edge Function becomes the authority for image analysis, preset
selection, final prompt assembly, and Veo request configuration. The mobile client sends:

- `tryOnResultId`
- selected `imageUrl`
- selected variation metadata when applicable
- an optional future explicit style override

The client no longer needs to invent scene, motion, camera, or lighting prose. Keeping this
logic server-side ensures that the exact selected image is analyzed, the Gemini key remains
server-side, and model/prompt updates do not require a mobile release.

### 2. Structured image analysis

After downloading the selected image, the Edge Function reuses its bytes for a lightweight
Gemini vision request. The default analysis model is configurable through
`GEMINI_VIDEO_ANALYSIS_MODEL`, with `gemini-2.5-flash` as the initial value because the active
backend already uses it for structured avatar-source analysis.

The analyzer returns strict JSON containing only generation-relevant visual facts:

```json
{
  "framing": "full_body",
  "stance": "crossed_legs",
  "footwear": "heels",
  "garment_motion": "fitted",
  "movement_space": "limited",
  "hands_risk": "medium",
  "motion_risk": "high",
  "confidence": 0.94
}
```

Allowed values are enumerated and normalized. The analyzer does not identify the person,
infer identity attributes, or write the creative prompt. Its sole responsibility is to
describe motion constraints.

### 3. Paired motion-camera preset library

Motion and camera instructions are selected as an inseparable pair. They are never randomized
independently because a safe subject action can become unstable when combined with an
incompatible camera move.

Initial presets:

| Preset | Eligibility | Subject direction | Camera direction |
|---|---|---|---|
| `pose_hold_push_in` | crossed legs, heels, seated, limited space, or uncertain analysis | subtle weight and shoulder settling; natural blink; preserve starting stance | stable eye-level full-body frame with one extremely slow push-in |
| `subtle_shift_locked` | full-body or three-quarter stable pose | one restrained weight shift, then hold | locked stabilized composition |
| `three_quarter_pivot` | full body, balanced uncrossed stance, sufficient foot visibility | one slow 20-30 degree pivot, then hold | locked eye-level full-body frame |
| `single_step_track` | full body, natural walking stance, safe footwear, ample foreground | one controlled step, then settle | one slow backward tracking move |
| `fabric_response_locked` | flowy skirt, dress, or layered outerwear with stable stance | small torso turn producing subtle garment response | locked full-body frame |
| `seated_upper_body` | seated or lower body unavailable | slight shoulder and chin turn; lower body remains fixed | slow, minimal push-in |

Hard rules override variety:

- Crossed legs or heels exclude walking and pivot presets.
- Cropped or occluded feet exclude walking and pivot presets.
- Fitted or structured garments exclude wind-driven or exaggerated fabric motion.
- A single reference image never receives a 360-degree turn.
- Low confidence selects `pose_hold_push_in`.

For different eligible images, selection is deterministic from the image/result identifier
and compatible preset set. This provides variety across images while keeping the same image
reproducible for debugging.

### 4. Prompt composition

The final Veo prompt has four concise sections:

1. **Shot contract:** one continuous eight-second luxury fashion lookbook shot.
2. **Selected subject motion:** exactly one preset-specific action.
3. **Selected camera motion:** exactly one compatible camera instruction.
4. **Fidelity contract:** preserve identity, anatomy, garment construction, color, pattern,
   fit, scene, and lighting from the source image.

The source image already defines appearance, scene, and lighting, so the prompt does not
replace them with generic studios, runways, rooftops, or nature scenes.

The current Gemini API documentation does not expose a `negativePrompt` parameter for this
endpoint. A concise **Avoid** block is therefore appended to the final prompt and covers
warped limbs and hands, sliding or floating feet, face morphing, body deformation, garment
changes, camera shake, rapid zooms, cuts, reframing, and cropped head or feet. Keep this block
separate in the prompt builder so it can move to an API-level negative-prompt field later if
the Gemini API documents support for one.

### 5. Veo request configuration

The Edge Function reads configuration from server environment variables with approved
defaults:

```text
VEO_VIDEO_MODEL=veo-3.1-fast-generate-preview
VEO_VIDEO_RESOLUTION=1080p
VEO_VIDEO_ASPECT_RATIO=9:16
VEO_VIDEO_DURATION_SECONDS=8
```

The request explicitly sends `resolution: "1080p"`, `aspectRatio: "9:16"`,
`durationSeconds: 8`, and `numberOfVideos: 1`. The Avoid block is part of the prompt rather
than an undocumented request field. Model configuration is not hardcoded because all selected
Veo models are preview models and may change.

### 6. Long-running completion behavior

Measured Fast generation took 315.5 seconds, while the current client poll loop stops after
approximately 300 seconds. Reaching the client polling limit must not mark the Veo operation
as failed.

- The UI may actively poll for up to ten minutes.
- If the user leaves or the active polling window ends, the result remains `processing`.
- Returning to the result resumes the existing `check` flow using the stored operation name.
- Only an explicit Veo error, safety filter, missing result, or server-side terminal timeout
  changes the result to `failed`.

This preserves the current two-phase Edge Function architecture while preventing successful
jobs from appearing to fail shortly before completion.

### 7. Metadata and observability

Each generation stores:

- video model and resolution
- analyzer model and schema version
- normalized image analysis
- selected preset and selection reason
- final prompt and its structured Avoid block
- analysis, queue, generation, download, and total timings when available
- Veo operation name and terminal status

Prompt and analysis logging must avoid image bytes, API keys, and unrelated user data.

## Failure Handling

- **Analysis request fails:** use `pose_hold_push_in`; generation can continue.
- **Analysis response is invalid:** normalize known fields and use the safe fallback.
- **Low analysis confidence:** use the safe fallback instead of guessing.
- **Veo submission fails before acceptance:** refund the reserved video credit through the
  existing failure path.
- **Client stops polling:** keep the job processing and resume later.
- **Veo safety filter or terminal error:** persist the exact terminal reason and use the
  existing failure/refund behavior.
- **Model environment variables are absent:** use the approved Fast/1080p/9:16/8-second
  defaults.
- **Model configuration contains an unsupported value:** fail before consuming a generation;
  never silently switch quality tiers.

## Cost and Credit Behavior

- One successful Fast 1080p eight-second clip costs $0.96 at the approved June 2026 Gemini
  API rate.
- Every Veo submission consumes a video credit because every successful generation has a
  material provider cost.
- Image analysis is reused within the request and may be cached by selected image URL/hash
  if a future regeneration workflow is added.
- The analysis model is not a reason to use Lite: preventing one malformed Fast generation
  saves more than repeated low-cost but unsuitable outputs.

## Testing

### Unit tests

- Normalize every allowed image-analysis enum and reject unexpected values.
- Crossed legs plus heels selects `pose_hold_push_in` and excludes walk/pivot presets.
- Cropped feet exclude walk/pivot presets.
- Balanced full-body stance can select `three_quarter_pivot`.
- Flowy garments can select `fabric_response_locked`; fitted garments cannot.
- Low confidence and analyzer errors select the safe fallback.
- Every generated prompt contains one subject-motion block and one camera block.
- Prompt assembly never adds 360 turns, shot cuts, macro inserts, or conflicting camera moves.
- Veo payload explicitly contains Fast, 1080p, 9:16, 8 seconds, and one result; its final
  prompt contains the required Avoid block.

### Integration tests

- Edge Function start action analyzes the selected variation image, stores the preset, and
  submits the resulting prompt to Veo.
- Existing credit reservation and refund paths remain correct when analysis or Veo fails.
- A processing job survives the five-minute mark and can complete after polling resumes.
- Completed video URL and generation metadata are persisted to the correct user-owned result.

### Evaluation set

Maintain a small private fixture set covering crossed legs with heels, stable standing pose,
walking stance, seated pose, cropped feet, fitted dress, structured tailoring, flowy dress,
and outdoor scene. Evaluate identity, garment fidelity, limb/foot stability, camera stability,
and framing—not only aesthetic preference.

Before release, compare at least five matched Fast-versus-Lite generations using identical
images and prompts. Fast remains the approved default unless the matched evaluation shows
Lite is materially equivalent on fashion fidelity and motion stability.

## Rollout

1. Add structured analyzer and preset tests using fixtures.
2. Run the director in logging-only mode in development to inspect selections without
   changing production prompts.
3. Enable Fast 1080p and image-aware prompting for internal test accounts.
4. Review failure rate, completion latency, preset distribution, and credit refunds.
5. Enable broadly after the evaluation set passes.

## Files Expected in the Implementation Plan

- `supabase/functions/veo-video-generation/index.ts` — analysis, preset selection, prompt
  assembly, explicit Veo configuration, metadata, and resilient status handling.
- A focused shared module under `supabase/functions/veo-video-generation/` or
  `supabase/functions/_shared/` — analyzer schema, normalization, preset rules, and prompt
  composition.
- Focused Deno tests for analysis normalization, preset selection, prompt construction, and
  Veo payload configuration.
- `src/services/virtualTryOnService.ts` — remove client creative prompt ownership and make
  polling/resume behavior tolerant of long-running successful jobs.
- Relevant Bring to Life UI surface — show durable processing state and resume checks without
  treating the active polling limit as terminal failure.

## Acceptance Criteria

- The production request uses `veo-3.1-fast-generate-preview` at explicit 1080p, 9:16, and
  eight seconds.
- Different images select different eligible motion-camera presets when their visual
  constraints differ.
- Crossed-leg, heeled, seated, cropped, or low-confidence images never receive walking or
  pivot directions.
- Every clip is directed as one continuous shot with one subject action and one camera move.
- The source identity, anatomy, outfit, scene, and lighting are explicitly preserved.
- Generation remains recoverable after five minutes and can complete after the user returns.
- Analysis, selected preset, final prompt, model, resolution, and timing are observable in
  result metadata.
