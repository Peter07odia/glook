# Image-Aware Fashion Video Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate stable, image-appropriate eight-second fashion videos with Veo 3.1 Fast at explicit 1080p while preserving identity, outfit fidelity, and recoverable long-running status.

**Architecture:** Move creative direction from the mobile service into the veo-video-generation Edge Function. A lightweight Gemini vision call normalizes the selected image into motion constraints, a pure director selects one compatible motion-camera preset, and a pure request builder submits one 1080p Veo job. Keep the existing start/check pipeline, but make the client tolerate and resume jobs that outlive the current five-minute polling window.

**Tech Stack:** React Native/Expo, TypeScript, Jest (jest-expo), Supabase Edge Functions, Supabase Storage/Postgres, Gemini API structured JSON, Veo 3.1 Fast.

---

## Scope and Worktree Safety

The checkout is already heavily modified. In particular, src/services/virtualTryOnService.ts, src/components/tryOn/useBringToLife.ts, src/components/screens/VirtualChangingRoomScreen.tsx, and the Gemini try-on backend contain user changes. Never reset, restore, reformat, or stage unrelated work. New files may use exact-path git add. Existing dirty files must use git add -p so only task-owned hunks are staged. Before every commit, inspect both git diff --cached --name-only and git diff --cached.

The approved design keeps one stored video per try-on result. Do not add a video gallery, replacement-video workflow, or schema migration.

## File Map

| File | Responsibility |
|---|---|
| supabase/functions/veo-video-generation/video-director.ts | Analysis types, normalization, preset selection, prompt construction |
| supabase/functions/veo-video-generation/video-director.test.ts | Pure director tests |
| supabase/functions/veo-video-generation/veo-request.ts | Environment normalization and Veo payload |
| supabase/functions/veo-video-generation/veo-request.test.ts | Model, resolution, duration, payload tests |
| supabase/functions/veo-video-generation/video-analysis-client.ts | Gemini image-analysis request and parsing |
| supabase/functions/veo-video-generation/video-analysis-client.test.ts | Fetch-injected analysis tests |
| supabase/functions/veo-video-generation/index.ts | Credit-safe IO, metadata, Veo start/check |
| src/services/videoGenerationRequest.ts | Pure mobile request and pending-operation helpers |
| src/services/__tests__/videoGenerationRequest.test.ts | Mobile request tests |
| src/services/virtualTryOnService.ts | Server-owned start request and ten-minute polling |
| src/components/tryOn/useBringToLife.ts | Start/resume UX |
| src/components/tryOn/__tests__/useBringToLife.test.ts | Completion, processing, resume, error tests |
| src/components/screens/VirtualChangingRoomScreen.tsx | Resume pending video when result returns |

---

### Task 1: Build the Pure Image-Aware Director

**Files:**
- Create: supabase/functions/veo-video-generation/video-director.ts
- Create: supabase/functions/veo-video-generation/video-director.test.ts

- [ ] **Step 1: Write failing safety and prompt tests**

~~~ts
import {
  SAFE_VIDEO_ANALYSIS,
  buildFashionVideoPrompt,
  normalizeVideoAnalysis,
  selectVideoPreset,
} from './video-director';

describe('fashion video director', () => {
  it('never walks or pivots crossed legs in heels', () => {
    const analysis = normalizeVideoAnalysis({
      framing: 'full_body', stance: 'crossed_legs', footwear: 'heels',
      garment_motion: 'fitted', movement_space: 'limited',
      hands_risk: 'medium', motion_risk: 'high', confidence: 0.96,
    });
    expect(selectVideoPreset(analysis, 'result-1').id).toBe('pose_hold_push_in');
  });

  it('uses the safe fallback when confidence is low', () => {
    expect(selectVideoPreset({ ...SAFE_VIDEO_ANALYSIS, confidence: 0.2 }, 'result-2').id)
      .toBe('pose_hold_push_in');
  });

  it('builds one continuous shot with one motion and camera block', () => {
    const prompt = buildFashionVideoPrompt('pose_hold_push_in');
    expect(prompt).toContain('Single continuous 8-second luxury fashion lookbook shot');
    expect(prompt).toContain('Avoid:');
    expect(prompt.match(/Subject motion:/g)).toHaveLength(1);
    expect(prompt.match(/Camera:/g)).toHaveLength(1);
    expect(prompt).not.toMatch(/360|macro insert|crane sweep|cutaway/i);
  });
});
~~~

- [ ] **Step 2: Run the test and verify module-not-found failure**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/video-director.test.ts
~~~

Expected: FAIL because video-director.ts does not exist.

- [ ] **Step 3: Implement the typed director**

Define these exact public types:

~~~ts
export type VideoFraming = 'full_body' | 'three_quarter' | 'portrait' | 'seated' | 'unknown';
export type VideoStance = 'stable_parallel' | 'crossed_legs' | 'walking' | 'seated' | 'unknown';
export type VideoFootwear = 'heels' | 'flats' | 'athletic' | 'unknown';
export type GarmentMotion = 'fitted' | 'structured' | 'flowy' | 'layered' | 'unknown';
export type RiskLevel = 'low' | 'medium' | 'high';
export type MovementSpace = 'ample' | 'limited' | 'unknown';
export type VideoPresetId =
  | 'pose_hold_push_in' | 'subtle_shift_locked' | 'three_quarter_pivot'
  | 'single_step_track' | 'fabric_response_locked' | 'seated_upper_body';

export interface VideoImageAnalysis {
  framing: VideoFraming;
  stance: VideoStance;
  footwear: VideoFootwear;
  garment_motion: GarmentMotion;
  movement_space: MovementSpace;
  hands_risk: RiskLevel;
  motion_risk: RiskLevel;
  confidence: number;
}

export interface VideoPreset {
  id: VideoPresetId;
  subjectMotion: string;
  camera: string;
}

export const VIDEO_DIRECTOR_VERSION = 'fashion-video-v1';
export const SAFE_VIDEO_ANALYSIS: VideoImageAnalysis = {
  framing: 'unknown', stance: 'unknown', footwear: 'unknown',
  garment_motion: 'unknown', movement_space: 'unknown',
  hands_risk: 'high', motion_risk: 'high', confidence: 0,
};
~~~

Implement normalizeVideoAnalysis by allowing only the enumerated values, clamping confidence to 0 through 1, and applying safe defaults. Implement compatibility exactly as follows:

~~~ts
function compatiblePresetIds(a: VideoImageAnalysis): VideoPresetId[] {
  if (a.confidence < 0.65) return ['pose_hold_push_in'];
  if (a.stance === 'seated' || a.framing === 'seated') return ['seated_upper_body'];
  if (a.stance === 'crossed_legs' || a.footwear === 'heels' || a.movement_space === 'limited') {
    return ['pose_hold_push_in', 'subtle_shift_locked'];
  }
  if (a.framing !== 'full_body') return ['subtle_shift_locked'];
  const ids: VideoPresetId[] = ['pose_hold_push_in', 'subtle_shift_locked'];
  if (a.stance === 'stable_parallel' && a.motion_risk !== 'high') ids.push('three_quarter_pivot');
  if (a.stance === 'walking' && a.movement_space === 'ample' && a.motion_risk === 'low') {
    ids.push('single_step_track');
  }
  if (a.garment_motion === 'flowy' || a.garment_motion === 'layered') {
    ids.push('fabric_response_locked');
  }
  return ids;
}
~~~

Choose deterministically with a small string hash of the result/image seed. Define the presets with these exact motion-camera pairs:

| Preset | Subject motion | Camera |
|---|---|---|
| pose_hold_push_in | Preserve the starting stance; add one subtle weight/shoulder shift, natural blink, slight chin turn, then settle. | Stable eye-level full-body frame with one extremely slow push-in; head and both feet remain visible. |
| subtle_shift_locked | Make one restrained weight shift, allow shoulders and free hand to settle, then hold. | Locked stabilized composition preserving the source framing. |
| three_quarter_pivot | Make one balanced 20-to-30-degree pivot into a three-quarter pose, then hold with grounded feet. | Locked eye-level full-body framing. |
| single_step_track | Take one controlled natural step, transfer weight, then settle. | One slow backward tracking move maintaining full-body framing. |
| fabric_response_locked | Make one small torso turn with subtle realistic fabric response, then hold. | Locked full-body framing without orbit, pan, or zoom. |
| seated_upper_body | Keep lower body fixed; make one slight shoulder/chin turn, then settle. | One minimal push-in preserving the seated composition. |

buildFashionVideoPrompt must join five labeled blocks: shot contract, subject motion, camera, fidelity, and Avoid. Never replace the source scene or lighting.

Use these exact fixed blocks:

~~~ts
const FIDELITY = 'Preserve the exact identity, face, expression, body proportions, hairstyle, skin tone, garment construction, fit, length, colors, patterns, footwear, scene, and lighting from the source image.';
const AVOID = 'Avoid: walking unless explicitly directed, spinning, 360-degree rotation, warped limbs or hands, extra fingers, sliding or floating feet, face morphing, body deformation, garment changes, camera shake, rapid zoom, cuts, shot changes, reframing, cropped head, or cropped feet.';
~~~

- [ ] **Step 4: Run the test and commit**

Expected: PASS.

~~~bash
git add supabase/functions/veo-video-generation/video-director.ts supabase/functions/veo-video-generation/video-director.test.ts
git diff --cached --name-only
git commit -m "feat(video): add image-aware fashion director"
~~~

---

### Task 2: Lock the Fast 1080p Veo Request

**Files:**
- Create: supabase/functions/veo-video-generation/veo-request.ts
- Create: supabase/functions/veo-video-generation/veo-request.test.ts

- [ ] **Step 1: Write failing configuration and payload tests**

~~~ts
import { buildVeoPayload, resolveVeoRuntimeConfig } from './veo-request';

describe('Veo request configuration', () => {
  it('defaults to approved production settings', () => {
    expect(resolveVeoRuntimeConfig({})).toEqual({
      model: 'veo-3.1-fast-generate-preview',
      resolution: '1080p',
      aspectRatio: '9:16',
      durationSeconds: 8,
      numberOfVideos: 1,
    });
  });

  it('rejects unsupported values instead of changing quality tiers', () => {
    expect(() => resolveVeoRuntimeConfig({ VEO_VIDEO_MODEL: 'unknown' }))
      .toThrow('Unsupported VEO_VIDEO_MODEL');
    expect(() => resolveVeoRuntimeConfig({ VEO_VIDEO_RESOLUTION: '4k' }))
      .toThrow('Unsupported VEO_VIDEO_RESOLUTION');
  });

  it('builds explicit 1080p request parameters', () => {
    const config = resolveVeoRuntimeConfig({});
    expect(buildVeoPayload({
      prompt: 'p', image: { mimeType: 'image/png', data: 'abc' }, config,
    })).toEqual(expect.objectContaining({
      parameters: {
        aspectRatio: '9:16', durationSeconds: 8,
        resolution: '1080p', numberOfVideos: 1,
      },
    }));
  });
});
~~~

- [ ] **Step 2: Verify failure, then implement the pure builder**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/veo-request.test.ts
~~~

Expected: FAIL because veo-request.ts does not exist.

~~~ts
export interface VeoRuntimeConfig {
  model: 'veo-3.1-fast-generate-preview';
  resolution: '1080p';
  aspectRatio: '9:16';
  durationSeconds: 8;
  numberOfVideos: 1;
}

export function resolveVeoRuntimeConfig(env: Record<string, string | undefined>): VeoRuntimeConfig {
  const model = env.VEO_VIDEO_MODEL || 'veo-3.1-fast-generate-preview';
  const resolution = env.VEO_VIDEO_RESOLUTION || '1080p';
  const aspectRatio = env.VEO_VIDEO_ASPECT_RATIO || '9:16';
  const duration = Number(env.VEO_VIDEO_DURATION_SECONDS || '8');
  if (model !== 'veo-3.1-fast-generate-preview') throw new Error('Unsupported VEO_VIDEO_MODEL: ' + model);
  if (resolution !== '1080p') throw new Error('Unsupported VEO_VIDEO_RESOLUTION: ' + resolution);
  if (aspectRatio !== '9:16') throw new Error('Unsupported VEO_VIDEO_ASPECT_RATIO: ' + aspectRatio);
  if (duration !== 8) throw new Error('Unsupported VEO_VIDEO_DURATION_SECONDS: ' + duration);
  return { model, resolution, aspectRatio, durationSeconds: 8, numberOfVideos: 1 };
}

export function buildVeoPayload(args: {
  prompt: string;
  image: { mimeType: string; data: string };
  config: VeoRuntimeConfig;
}) {
  return {
    instances: [{
      prompt: args.prompt,
      image: { bytesBase64Encoded: args.image.data, mimeType: args.image.mimeType },
    }],
    parameters: {
      aspectRatio: args.config.aspectRatio,
      durationSeconds: args.config.durationSeconds,
      resolution: args.config.resolution,
      numberOfVideos: args.config.numberOfVideos,
    },
  };
}
~~~

- [ ] **Step 3: Run the test and commit**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/veo-request.test.ts
git add supabase/functions/veo-video-generation/veo-request.ts supabase/functions/veo-video-generation/veo-request.test.ts
git diff --cached --name-only
git commit -m "feat(video): configure Veo Fast 1080p requests"
~~~

---

### Task 3: Add the Gemini Image Analysis Client

**Files:**
- Create: supabase/functions/veo-video-generation/video-analysis-client.ts
- Create: supabase/functions/veo-video-generation/video-analysis-client.test.ts

- [ ] **Step 1: Write failing fetch-injected tests**

Test valid structured JSON, malformed JSON, missing text, and non-2xx Gemini responses. The success mock must use the real candidates/content/parts/text response shape:

~~~ts
const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: JSON.stringify({
    framing: 'full_body', stance: 'crossed_legs', footwear: 'heels',
    garment_motion: 'fitted', movement_space: 'limited',
    hands_risk: 'medium', motion_risk: 'high', confidence: 0.95,
  }) }] } }],
}), { status: 200 }));
~~~

Run:

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/video-analysis-client.test.ts
~~~

Expected: FAIL because the module is absent.

- [ ] **Step 2: Implement analyzeVideoSource**

Post to the Gemini generateContent endpoint with the API key header, image inlineData, and an instruction that forbids identity recognition and requests only motion constraints. Use responseMimeType application/json, responseModalities TEXT, temperature 0.1, and this enum-constrained responseSchema:

~~~ts
{
  type: 'object',
  properties: {
    framing: { type: 'string', enum: ['full_body', 'three_quarter', 'portrait', 'seated', 'unknown'] },
    stance: { type: 'string', enum: ['stable_parallel', 'crossed_legs', 'walking', 'seated', 'unknown'] },
    footwear: { type: 'string', enum: ['heels', 'flats', 'athletic', 'unknown'] },
    garment_motion: { type: 'string', enum: ['fitted', 'structured', 'flowy', 'layered', 'unknown'] },
    movement_space: { type: 'string', enum: ['ample', 'limited', 'unknown'] },
    hands_risk: { type: 'string', enum: ['low', 'medium', 'high'] },
    motion_risk: { type: 'string', enum: ['low', 'medium', 'high'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
  required: [
    'framing', 'stance', 'footwear', 'garment_motion',
    'movement_space', 'hands_risk', 'motion_risk', 'confidence',
  ],
}
~~~

Extract candidates[0].content.parts[].text, parse JSON, and return normalizeVideoAnalysis(parsed). Throw a specific error for HTTP failure, missing text, or invalid JSON; index.ts owns fallback behavior. Accept fetchImpl as a dependency defaulting to fetch.

- [ ] **Step 3: Run tests and commit**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/video-analysis-client.test.ts
git add supabase/functions/veo-video-generation/video-analysis-client.ts supabase/functions/veo-video-generation/video-analysis-client.test.ts
git diff --cached --name-only
git commit -m "feat(video): analyze source motion constraints"
~~~

---

### Task 4: Integrate the Director into the Edge Function

**Files:**
- Modify: supabase/functions/veo-video-generation/index.ts:8-270
- Test: all three supabase/functions/veo-video-generation/*.test.ts files

- [ ] **Step 1: Import the tested boundaries and remove DEFAULT_MODEL**

Import video-director.ts, video-analysis-client.ts, and veo-request.ts. Resolve the four VEO_VIDEO environment variables at the beginning of handleStart. Invalid configuration must throw before consumeVideoCredit.

- [ ] **Step 2: Make the client prompt optional and generate direction server-side**

Validate only tryOnResultId and imageUrl. After ownership/config/key checks, reserve credit, fetch the image once, and execute:

~~~ts
const analysisModel = Deno.env.get('GEMINI_VIDEO_ANALYSIS_MODEL') || 'gemini-2.5-flash';
let analysis = SAFE_VIDEO_ANALYSIS;
let analysisFallbackReason: string | null = null;
const analysisStartedAt = Date.now();
try {
  analysis = await analyzeVideoSource({
    apiKey: geminiApiKey,
    model: analysisModel,
    image: imageData,
  });
} catch (error) {
  analysisFallbackReason = error instanceof Error ? error.message : 'analysis_failed';
}
const analysisDurationMs = Date.now() - analysisStartedAt;
const preset = selectVideoPreset(analysis, tryOnResultId + ':' + imageUrl);
const prompt = buildFashionVideoPrompt(preset.id);
const veoPayload = buildVeoPayload({ prompt, image: imageData, config });
~~~

- [ ] **Step 3: Make credit refund behavior atomic before Veo acceptance**

Wrap every post-reservation step through operation-name validation in one try/catch. If it throws before a valid operationName and videoReservation exists, call refundVideoCredit exactly once. Never refund merely because client polling stops.

- [ ] **Step 4: Persist observable metadata**

Patch model, 1080p resolution, aspect ratio, duration, analysis model, normalized analysis, fallback reason, director version, preset id, final prompt, analysis duration, operation name, and generation status. Never log/store image bytes or secrets. Use config.model in the predictLongRunning URL.

- [ ] **Step 5: Run focused tests and commit**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/video-director.test.ts supabase/functions/veo-video-generation/veo-request.test.ts supabase/functions/veo-video-generation/video-analysis-client.test.ts
git diff --check -- supabase/functions/veo-video-generation
git add supabase/functions/veo-video-generation/index.ts
git diff --cached --name-only
git commit -m "feat(video): direct Veo prompts from source images"
~~~

---

### Task 5: Remove Client Creative Prompt Ownership

**Files:**
- Create: src/services/videoGenerationRequest.ts
- Create: src/services/__tests__/videoGenerationRequest.test.ts
- Modify: src/services/virtualTryOnService.ts:164-173,2174-2630,2668-2698

- [ ] **Step 1: Write a failing request contract test**

~~~ts
import { buildVideoStartRequest, hasPendingVeoOperation } from '../videoGenerationRequest';

describe('video generation request', () => {
  it('sends selected-image metadata without creative prompt fields', () => {
    const body = buildVideoStartRequest('result-1', 'https://img/look.png', {
      variationId: 'variation-1', variationType: 'pose',
      variationValue: 'Confident stance', variationLabel: 'Confident stance',
    });
    expect(body).toEqual(expect.objectContaining({
      action: 'start', tryOnResultId: 'result-1',
      imageUrl: 'https://img/look.png', variationId: 'variation-1',
    }));
    expect(body).not.toHaveProperty('prompt');
    expect(body).not.toHaveProperty('aspectRatio');
    expect(body).not.toHaveProperty('durationSeconds');
  });

  it('recognizes a resumable pending operation', () => {
    expect(hasPendingVeoOperation({
      result_video_url: null,
      processing_metadata: {
        video_generation_status: 'processing',
        veo_operation_name: 'models/op-1',
      },
    })).toBe(true);
  });
});
~~~

- [ ] **Step 2: Verify failure, then implement the pure helper**

~~~bash
npm test -- --runInBand src/services/__tests__/videoGenerationRequest.test.ts
~~~

Implement buildVideoStartRequest with action, result id, image URL, and nullable variation id/type/value/label only. Implement hasPendingVeoOperation by requiring no result video URL, processing metadata status processing, and a non-empty Veo operation name.

- [ ] **Step 3: Route virtualTryOnService through the helper**

Keep authentication, selected image/variation resolution, provider guard, and existing-video guard. Before starting, return success for hasPendingVeoOperation so the caller resumes polling without another credit. Invoke the Edge Function with buildVideoStartRequest. Remove prompt, sceneDescription, and targetGender from VideoGenerationOptions, then remove deriveVideoTargetGender, deriveSceneDescription, buildVideoPrompt, and client updateVideoVariationMetadata because the server now owns them.

- [ ] **Step 4: Run focused tests/typecheck and commit**

~~~bash
npm test -- --runInBand src/services/__tests__/videoGenerationRequest.test.ts src/components/tryOn/__tests__/useBringToLife.test.ts
npm run typecheck
git add src/services/videoGenerationRequest.ts src/services/__tests__/videoGenerationRequest.test.ts
git add -p src/services/virtualTryOnService.ts
git diff --cached --name-only
git diff --cached
git commit -m "refactor(video): move prompt ownership to backend"
~~~

If typecheck exposes unrelated dirty-tree failures, record exact output; do not edit unrelated files.

---

### Task 6: Make Long-Running Jobs Non-Terminal and Resumable

**Files:**
- Modify: src/services/virtualTryOnService.ts:2742-2808
- Modify: src/components/tryOn/useBringToLife.ts
- Modify: src/components/tryOn/__tests__/useBringToLife.test.ts
- Modify: src/components/screens/VirtualChangingRoomScreen.tsx:1990-2030,3520-3575

- [ ] **Step 1: Add failing processing and resume tests**

~~~ts
it('treats the polling limit as still processing, not failure', async () => {
  mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
  mockPoll.mockResolvedValue({
    id: 'r1', result_video_url: null, processing_status: 'processing',
    processing_metadata: {
      video_generation_status: 'processing', veo_operation_name: 'op-1',
    },
  });
  await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
  expect(Alert.alert).toHaveBeenCalledWith(
    'Video Still Processing', expect.stringMatching(/check back/i), expect.any(Array),
  );
});

it('resumes without submitting another generation', async () => {
  mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });
  await runBringToLife({
    resultId: 'r1', imageUrl: 'https://i/img.png', resumeOnly: true,
  });
  expect(mockGenerate).not.toHaveBeenCalled();
  expect(mockPoll).toHaveBeenCalledWith('r1');
});
~~~

Add resumeOnly?: boolean to BringToLifeInput.

- [ ] **Step 2: Verify the new tests fail**

~~~bash
npm test -- --runInBand src/components/tryOn/__tests__/useBringToLife.test.ts
~~~

- [ ] **Step 3: Extend polling without manufacturing failure**

Change pollVideoGeneration default attempts from 60 to 120 at the existing five-second interval. Retain lastResult and return it when the active poll window ends. Return immediately for a video URL or actual failed state. Never update processing_status to failed because client polling ended.

- [ ] **Step 4: Teach the hook to start or resume**

Skip generateVideoForResult when resumeOnly is true, then poll normally. After polling: existing video means success; processing state displays Video Still Processing with a check-back-later message; only failed/unknown state enters the failure path.

- [ ] **Step 5: Resume once when a pending result returns to canvas**

Import hasPendingVeoOperation. Add a Set ref and effect:

~~~ts
const resumedVideoIdsRef = useRef(new Set<string>());

useEffect(() => {
  const result = canvasTryOnResult;
  if (!result || !hasPendingVeoOperation(result) || resumedVideoIdsRef.current.has(result.id)) return;
  resumedVideoIdsRef.current.add(result.id);
  void bringToLife({
    resultId: result.id,
    imageUrl: result.result_image_url ?? null,
    resumeOnly: true,
  });
}, [
  canvasTryOnResult?.id,
  canvasTryOnResult?.processing_metadata?.video_generation_status,
  bringToLife,
]);
~~~

This path must only call check/poll, never start or consume credit.

- [ ] **Step 6: Run tests/typecheck and commit**

~~~bash
npm test -- --runInBand src/components/tryOn/__tests__/useBringToLife.test.ts src/services/__tests__/videoGenerationRequest.test.ts
npm run typecheck
git add -p src/services/virtualTryOnService.ts src/components/tryOn/useBringToLife.ts src/components/tryOn/__tests__/useBringToLife.test.ts src/components/screens/VirtualChangingRoomScreen.tsx
git diff --cached --name-only
git diff --cached
git commit -m "fix(video): resume long-running Veo jobs"
~~~

---

### Task 7: Verify the Complete Flow and Quality

**Files:**
- Verify: all File Map entries
- Reference: docs/superpowers/specs/2026-06-29-image-aware-fashion-video-generation-design.md

- [ ] **Step 1: Run the complete focused suite**

~~~bash
npm test -- --runInBand supabase/functions/veo-video-generation/video-director.test.ts supabase/functions/veo-video-generation/veo-request.test.ts supabase/functions/veo-video-generation/video-analysis-client.test.ts src/services/__tests__/videoGenerationRequest.test.ts src/components/tryOn/__tests__/useBringToLife.test.ts
npm run typecheck
git diff --check
~~~

Expected: focused suites pass and no new type/whitespace errors.

- [ ] **Step 2: Verify deployed environment names without printing secrets**

Deploy first to the internal/staging Supabase environment. Do not enable the new director in the production project until the two paid smoke tests and the matched evaluation below pass.

~~~text
VEO_VIDEO_MODEL=veo-3.1-fast-generate-preview
VEO_VIDEO_RESOLUTION=1080p
VEO_VIDEO_ASPECT_RATIO=9:16
VEO_VIDEO_DURATION_SECONDS=8
GEMINI_VIDEO_ANALYSIS_MODEL=gemini-2.5-flash
~~~

Never print GEMINI_API_KEY or service-role values.

- [ ] **Step 3: Run one paid crossed-leg/heels smoke test**

Expected metadata: Fast preview model, 1080p, pose_hold_push_in, completed. Visually confirm no walking/spin, stable knees/feet, complete head/shoes, unchanged face/dress/zipper/pockets/colors, and one restrained push-in.

- [ ] **Step 4: Run one balanced-stance smoke test**

Confirm analysis is not crossed legs, selection remains within compatible presets, and the clip contains one subject action and one camera concept.

- [ ] **Step 5: Verify resume after five minutes**

Allow a job to exceed five minutes or background the app. Return to canvas and confirm the existing operation resumes, no second credit is consumed, and status remains honestly processing until terminal.

- [ ] **Step 6: Record a matched Fast-versus-Lite evaluation outside source control**

For five identical image/prompt pairs, record resolution, latency, provider cost, identity fidelity, outfit fidelity, limb/foot stability, and camera stability. Keep Fast 1080p unless Lite is materially equivalent on fashion fidelity, not merely faster.

- [ ] **Step 7: Commit only test-owned corrections if verification changed files**

~~~bash
git add -p supabase/functions/veo-video-generation src/services/videoGenerationRequest.ts src/services/__tests__/videoGenerationRequest.test.ts src/services/virtualTryOnService.ts src/components/tryOn/useBringToLife.ts src/components/tryOn/__tests__/useBringToLife.test.ts src/components/screens/VirtualChangingRoomScreen.tsx
git diff --cached --name-only
git diff --cached
git commit -m "test(video): verify image-aware Veo generation"
~~~

Do not create an empty commit or stage unrelated work.
