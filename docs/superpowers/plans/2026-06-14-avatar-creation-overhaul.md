# Avatar Creation Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make avatar creation produce consistent, high-resemblance avatars (especially women's figure) on a white floating background, with a quality floor (retry-on-fail), multi-photo references, and an audit trail.

**Architecture:** Server-side work lives in the `gemini-virtual-tryon` Edge Function (`create_avatar` op) and its `avatar-analysis.ts` helpers. Client work spans `virtualTryOnService.ts`, `supabaseEdgeFunctionService.ts`, and `VirtualChangingRoomScreen.tsx`. Pure functions are unit-tested under jest-expo; the Deno edge handler (`index.ts`) and React UI are verified manually on device. The single biggest unknown (REST config shape) is resolved by a live API probe in Task 0 before any code depends on it.

**Tech Stack:** Deno Edge Functions, Google Gemini `gemini-3-pro-image`, React Native + Expo, TypeScript, jest-expo, Supabase Storage + Postgres.

---

## File Structure

| File | Responsibility | Action |
|---|---|---|
| `supabase/functions/gemini-virtual-tryon/avatar-analysis.ts` | Gender-aware outfit instruction, prompt-version constant, multi-ref + fidelity prompt fragments | Modify |
| `supabase/functions/gemini-virtual-tryon/avatar-analysis.test.ts` | Unit tests for the above pure functions | Modify |
| `supabase/functions/gemini-virtual-tryon/index.ts` | `create_avatar`: multi-photo fetch, `responseFormat.image` config, retry-on-fail + scoring, persist audit fields | Modify |
| `src/lib/services/supabaseEdgeFunctionService.ts` | `AvatarCreationParams` + payload: side/back URLs | Modify |
| `src/services/virtualTryOnService.ts` | `AvatarCreationRequest` + upload side/back, pass URLs | Modify |
| `src/components/screens/VirtualChangingRoomScreen.tsx` | No-crop picker, pass side/back, warn-only gate, white canvas | Modify |

---

## Task 0: Resolve the REST config shape (BLOCKING, no code commit)

**Files:** none (investigation only)

This determines whether the edge fn should send `generationConfig.imageConfig` (current) or `generationConfig.responseFormat.image` (current docs). All later tasks that set aspect ratio / image size depend on the answer.

- [ ] **Step 1: Get the Gemini API key from Supabase secrets (already authed)**

Run: `supabase secrets list | grep GEMINI_API_KEY`
Expected: the key exists (digest shown). The plaintext is needed for the probe; export it locally from `.env`/`.env.local` if present, otherwise ask the user to paste it for a one-off probe. Do NOT commit the key.

- [ ] **Step 2: Probe both config shapes against `gemini-3-pro-image`**

Run two minimal `curl` calls (replace `$KEY`), each requesting a 2:3 4K image from a trivial text prompt, one per shape:

```bash
# Shape A: responseFormat.image
curl -s "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image:generateContent" \
  -H "x-goog-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"a red square"}]}],"generationConfig":{"responseModalities":["IMAGE"],"responseFormat":{"image":{"aspectRatio":"2:3","imageSize":"4K"}}}}' \
  | python3 -c "import sys,json,base64; d=json.load(sys.stdin); p=[x for x in d.get('candidates',[{}])[0].get('content',{}).get('parts',[]) if 'inlineData' in x]; b=base64.b64decode(p[0]['inlineData']['data']) if p else b''; print('A bytes:',len(b), 'err:', d.get('error',{}).get('message'))"

# Shape B: imageConfig (current code)
curl -s "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image:generateContent" \
  -H "x-goog-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"a red square"}]}],"generationConfig":{"responseModalities":["IMAGE"],"imageConfig":{"aspectRatio":"2:3","imageSize":"4K"}}}' \
  | python3 -c "import sys,json,base64; d=json.load(sys.stdin); p=[x for x in d.get('candidates',[{}])[0].get('content',{}).get('parts',[]) if 'inlineData' in x]; b=base64.b64decode(p[0]['inlineData']['data']) if p else b''; print('B bytes:',len(b), 'err:', d.get('error',{}).get('message'))"
```

Expected: one or both return image bytes. The decisive signal is **pixel dimensions**: pipe the bytes through an image-size check (the edge fn already has `parsePngDimensions`; offline, use `python3 -c "from PIL import Image,io; ..."` if PIL is available, else save the file and `file`/`sips -g pixelWidth -g pixelHeight`). A true 4K 2:3 image is ~2730x4096. If a shape returns ~1.4K, that shape is being ignored.

- [ ] **Step 3: Record the verdict**

```
CONFIG_SHAPE VERDICT (resolved 2026-06-14 via live probe against gemini-3-pro-image):
  imageConfig  ← KEEP CURRENT CODE UNCHANGED.

  Evidence:
  - Shape B `generationConfig.imageConfig{aspectRatio:"2:3",imageSize:"4K"}` → 200,
    returned a real 3392x5056 image (ratio 0.671 ≈ 2:3). 4K/2:3 IS honored today.
  - Shape A `generationConfig.responseFormat.image{aspectRatio:"2:3",...}` → 400
    INVALID_ARGUMENT: the responseFormat path uses a RESTRICTED AspectRatio enum that
    rejects "2:3". Migrating to it would BREAK avatar generation.

  => Task 5 Step 1 is a NO-OP. Do NOT change callGeminiAPI's config block.
     The earlier "imageConfig may be ignored / 4K→1.4K" concern is DISPROVEN for this model.
```

---

## Task 1: Gender-aware body-preserving outfit instruction

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/avatar-analysis.ts:132-134`
- Test: `supabase/functions/gemini-virtual-tryon/avatar-analysis.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `avatar-analysis.test.ts` inside the existing `describe('avatar analysis helpers', ...)`:

```ts
  it('returns gender-specific body-preserving outfit instructions', () => {
    const female = getAvatarBaseClothingInstruction('female');
    const male = getAvatarBaseClothingInstruction('male');
    const neutral = getAvatarBaseClothingInstruction('neutral');

    expect(female).toMatch(/dove-gray|dove gray/i);
    expect(female).toMatch(/legging|slim pants/i);
    expect(female).not.toMatch(/white crew-neck t-shirt/i);
    expect(male).toMatch(/dove-gray|dove gray/i);
    expect(male).toMatch(/t-shirt/i);
    expect(neutral).toMatch(/dove-gray|dove gray/i);
    // No slimming language; all variants follow the body's natural lines
    expect(female).toMatch(/natural lines|follow the body/i);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --runInBand avatar-analysis.test.ts`
Expected: FAIL — current function returns the white-tee/slim-black-pants string for all genders.

- [ ] **Step 3: Implement gender-specific instruction**

Replace `getAvatarBaseClothingInstruction` in `avatar-analysis.ts`:

```ts
export function getAvatarBaseClothingInstruction(gender: AvatarPromptGender): string {
  const common =
    ' Keep the outfit unbranded, non-stylized, and practical for digital outfit overlays.' +
    ' The garments must follow the body\'s natural lines without compression or shapewear effect.';
  if (gender === 'female') {
    return (
      'Dress the person in a fitted dove-gray crew-neck or tank top and matte medium-gray ' +
      'full-length leggings or straight slim pants that follow the body\'s natural lines, ' +
      'with neutral low-profile shoes or barefoot.' + common
    );
  }
  if (gender === 'male') {
    return (
      'Dress the person in a fitted dove-gray crew-neck t-shirt and matte medium-gray ' +
      'straight slim full-length pants, with neutral low-profile shoes or barefoot.' + common
    );
  }
  return (
    'Dress the person in a fitted dove-gray crew-neck top and matte medium-gray ' +
    'straight slim full-length pants, with neutral low-profile shoes or barefoot.' + common
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --runInBand avatar-analysis.test.ts`
Expected: PASS (all existing tests in the file still pass too).

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/avatar-analysis.ts supabase/functions/gemini-virtual-tryon/avatar-analysis.test.ts
git commit -m "feat(avatar): gender-aware body-preserving base outfit instruction

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Prompt-version constant + exported prompt fragments

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/avatar-analysis.ts` (add exports near top)
- Test: `supabase/functions/gemini-virtual-tryon/avatar-analysis.test.ts`

Extract the fidelity clause, white-background instruction, and multi-reference instruction into exported constants/functions so they are testable and reused by `index.ts`. Add a `AVATAR_PROMPT_VERSION` constant.

- [ ] **Step 1: Write the failing test**

Add to `avatar-analysis.test.ts`:

```ts
  it('exposes a prompt version and fidelity/background/multi-ref fragments', () => {
    expect(AVATAR_PROMPT_VERSION).toMatch(/^avatar-v\d/);
    expect(AVATAR_FIDELITY_CLAUSE).toMatch(/waist/i);
    expect(AVATAR_FIDELITY_CLAUSE).toMatch(/do not slim/i);
    expect(AVATAR_WHITE_BACKGROUND_INSTRUCTION).toMatch(/#FFFFFF/i);
    expect(AVATAR_WHITE_BACKGROUND_INSTRUCTION).toMatch(/contact shadow/i);
    expect(buildAvatarMultiReferenceInstruction(true)).toMatch(/first image/i);
    expect(buildAvatarMultiReferenceInstruction(false)).toBe('');
  });
```

Add these names to the existing import at the top of the test file:

```ts
import {
  AVATAR_PROMPT_VERSION,
  AVATAR_FIDELITY_CLAUSE,
  AVATAR_WHITE_BACKGROUND_INSTRUCTION,
  buildAvatarMultiReferenceInstruction,
  getAvatarBaseClothingInstruction,
  normalizeAvatarImageSize,
  normalizeAvatarSourceAnalysis,
  resolveAvatarPromptGender,
} from './avatar-analysis';
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --runInBand avatar-analysis.test.ts`
Expected: FAIL — names not exported.

- [ ] **Step 3: Implement the constants/functions**

Add to `avatar-analysis.ts` (near the top, after the type exports):

```ts
export const AVATAR_PROMPT_VERSION = 'avatar-v2-2026-06-14';

export const AVATAR_FIDELITY_CLAUSE =
  'Preserve the subject\'s natural body proportions — bust, waist, hip width, shoulder ' +
  'width, torso length, and leg proportions. Do not slim, smooth, beautify, age, de-age, ' +
  'or alter body type, ethnicity, or skin tone. No compression or shapewear effect.';

export const AVATAR_WHITE_BACKGROUND_INSTRUCTION =
  'Pure white #FFFFFF background — no studio wall, no floor seam, no props, no gray ' +
  'backdrop. Full-body subject centered for a clean floating try-on-canvas look. Add only ' +
  'a very subtle soft contact shadow directly under the feet for grounding.';

export function buildAvatarMultiReferenceInstruction(hasAdditionalViews: boolean): string {
  if (!hasAdditionalViews) return '';
  return (
    'The first image is the definitive face and identity reference. Use the additional ' +
    'view(s) to accurately reconstruct body shape, proportions, and posture.'
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --runInBand avatar-analysis.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/avatar-analysis.ts supabase/functions/gemini-virtual-tryon/avatar-analysis.test.ts
git commit -m "feat(avatar): export prompt version + fidelity/background/multi-ref fragments

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Rewrite buildAvatarPrompt to use new fragments (edge index.ts)

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts:390-429` (the `buildAvatarPrompt` function) and its import block at lines 31-37.

`buildAvatarPrompt` lives in `index.ts` (Deno, not jest-tested). Verify by reading the function after editing. The current requirement #3 hardcodes `#f0f0f0`; replace with the white-bg fragment. Add the fidelity clause and multi-ref instruction.

- [ ] **Step 1: Add new imports**

In the `avatar-analysis.ts` import block (index.ts:31-37), add the new names:

```ts
import {
  AVATAR_FIDELITY_CLAUSE,
  AVATAR_PROMPT_VERSION,
  AVATAR_WHITE_BACKGROUND_INSTRUCTION,
  buildAvatarMultiReferenceInstruction,
  buildAvatarSourceAnalysisPrompt,
  getAvatarBaseClothingInstruction,
  normalizeAvatarImageSize,
  normalizeAvatarSourceAnalysis,
  resolveAvatarPromptGender,
} from './avatar-analysis.ts';
```

- [ ] **Step 2: Rewrite buildAvatarPrompt signature + body**

Replace the function at index.ts:392 with (note new `hasAdditionalViews` param, defaulted false so existing callers still compile until Task 5 updates them):

```ts
function buildAvatarPrompt(gender, override, sourceAnalysis = null, hasAdditionalViews = false) {
  const normalizedGender = gender === 'male' || gender === 'female' ? gender : 'neutral';
  const clothingInstruction = getAvatarBaseClothingInstruction(normalizedGender);
  const multiRef = buildAvatarMultiReferenceInstruction(hasAdditionalViews);
  const analysisGuidance = sourceAnalysis ? `SOURCE PHOTO ANALYSIS:
- detected presentation: ${sourceAnalysis.detected_presentation}
- confidence: ${sourceAnalysis.confidence}
- image quality: ${sourceAnalysis.image_quality}
- key issues: ${Array.isArray(sourceAnalysis.issues) && sourceAnalysis.issues.length > 0 ? sourceAnalysis.issues.join('; ') : 'none reported'}` : '';
  const dimensionGuidelines = `**CRITICAL OUTPUT DIMENSIONS (HIGHEST PRIORITY):**
- Aspect Ratio:** The final image MUST have a 2:3 portrait aspect ratio. This is the most important rule`;
  const requirements = `MANDATORY REQUIREMENTS:
1. FULL BODY - The output image must show the complete full body from head to feet within the 2:3 aspect ratio.
2. CAMERA DISTANCE - Use a realistic fashion-photo full-body composition with the camera positioned 10-15 feet away. The person should occupy roughly 55-65% of the image height with visible space above the head, below the feet, and around both sides.
3. BACKGROUND - ${AVATAR_WHITE_BACKGROUND_INSTRUCTION}
4. OUTFIT - ${clothingInstruction}
5. IDENTITY - Preserve the person's exact face, hair, body shape, skin tone, and visual gender presentation from the source photo. Do not feminize or masculinize the person.
6. BODY FIDELITY - ${AVATAR_FIDELITY_CLAUSE}
7. POSE - Maintain a standard relaxed standing pose with natural arms positioning and straight posture.
8. QUALITY - Produce photorealistic, professional e-commerce quality imagery.
9. LOWER BODY BASE CLOTHING - The lower garment must visibly remain full-length with two separate legs and a clear inseam.
10. HANDLE CROPPED IMAGES - If the input image is cropped (e.g., only shows the upper body), you MUST realistically generate the missing parts of the body (legs, feet, etc.) to create a complete full-body image.
${multiRef ? `11. MULTI-REFERENCE - ${multiRef}\n` : ''}OUTPUT - Return only the final image with no text or extra elements.`;
  if (override && override.trim().length > 0) {
    return `${override.trim()}

${analysisGuidance}

${dimensionGuidelines}

${requirements}`;
  }
  return `You are an expert fashion photographer AI. Transform the person in this image into a full-body fashion model photo suitable for an e-commerce website.

${analysisGuidance}

${dimensionGuidelines}

${requirements}`;
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors from index.ts. (Deno-style imports in this file are already ignored by the app tsconfig; confirm no NEW errors appear vs. baseline. If the baseline already has Deno import errors for this file, ensure the count/identity is unchanged.)

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "feat(avatar): white floating background + fidelity clause + multi-ref in prompt

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: Client — accept and upload side/back photos

**Files:**
- Modify: `src/services/virtualTryOnService.ts:22-27` (`AvatarCreationRequest`) and the `createGeminiAvatar` upload/payload region (`:190-282`)
- Modify: `src/lib/services/supabaseEdgeFunctionService.ts:11-17` (`AvatarCreationParams`) and `createAvatar` payload (`:300-305`)

- [ ] **Step 1: Extend AvatarCreationRequest**

In `virtualTryOnService.ts`, replace the interface (lines 22-27):

```ts
export interface AvatarCreationRequest {
  imageUri?: string; // React Native file URI (front view; uploaded to Storage)
  sideImageUri?: string; // optional side view
  backImageUri?: string; // optional back view
  userPhotoBase64?: string;
  userPhotoUrl?: string;
  avatarType?: 'custom' | 'generic';
}
```

- [ ] **Step 2: Upload side/back when present and add to payload**

In `createGeminiAvatar`, after the front `photoUrl` is resolved (after line 249) and before building the fetch body, add a helper-based upload for side/back. Insert:

```ts
      const uploadOptionalView = async (uri?: string, label?: string): Promise<string | undefined> => {
        if (!uri) return undefined;
        try {
          const resp = await fetch(uri);
          if (!resp.ok) throw new Error(`read ${resp.status}`);
          const buf = await resp.arrayBuffer();
          const path = `${user.id}/avatars/avatar-${label}-${user.id}-${Date.now()}.jpg`;
          const { error } = await supabase.storage.from('avatars').upload(path, buf, {
            contentType: 'image/jpeg',
            upsert: true,
          });
          if (error) throw new Error(error.message);
          return supabase.storage.from('avatars').getPublicUrl(path).data?.publicUrl;
        } catch (e) {
          console.warn(`⚠️ Optional ${label} view upload failed, proceeding without it:`, e);
          return undefined;
        }
      };
      const sidePhotoUrl = await uploadOptionalView(request.sideImageUri, 'side');
      const backPhotoUrl = await uploadOptionalView(request.backImageUri, 'back');
```

Then update the fetch body (lines 275-280) to include them:

```ts
          body: JSON.stringify({
            operation: 'create_avatar',
            userId: user.id,
            userPhotoBase64: request.userPhotoBase64,
            userPhotoUrl: photoUrl,
            sidePhotoUrl,
            backPhotoUrl,
          })
```

- [ ] **Step 3: Mirror in supabaseEdgeFunctionService.ts**

Replace `AvatarCreationParams` (lines 11-17):

```ts
interface AvatarCreationParams {
  imageUri: string;
  sidePhotoUrl?: string;
  backPhotoUrl?: string;
  userId: string;
  gender?: 'male' | 'female';
  uploadedImageUrl?: string;
  avatarSourceAnalysis?: AvatarSourceAnalysis;
}
```

And update its payload (lines 300-305):

```ts
      const edgeFunctionPayload = {
        operation: 'create_avatar',
        userId: params.userId,
        userPhotoUrl: publicUrl,
        sidePhotoUrl: params.sidePhotoUrl,
        backPhotoUrl: params.backPhotoUrl,
        avatarSourceAnalysis: params.avatarSourceAnalysis,
      };
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add src/services/virtualTryOnService.ts src/lib/services/supabaseEdgeFunctionService.ts
git commit -m "feat(avatar): client accepts and uploads optional side/back reference views

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Edge create_avatar — multi-photo, responseFormat config, retry-on-fail + scoring, audit persist

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts` — `callGeminiAPI` config block (`:318-326`), the `create_avatar` operation block (`:1094-1210`).

This is the core task. Uses `CONFIG_SHAPE` verdict from Task 0.

- [ ] **Step 1: NO-OP — config shape already correct (Task 0 verdict: `imageConfig`)**

Task 0's live probe proved `generationConfig.imageConfig` (the current code at index.ts:318-326) correctly produces 4K/2:3, and the `responseFormat.image` alternative rejects `"2:3"` with a 400. **Do NOT change `callGeminiAPI`.** Leave index.ts:318-326 exactly as-is. This step exists only to document that the migration was investigated and deliberately not made.

- [ ] **Step 2: Add a scoring helper that compares a generated avatar to the source photo**

Add near `performIdentityValidation` (index.ts, after line 498). Reuses the same validator prompt against the SOURCE photo. Returns score 0 on any failure (never throws):

```ts
async function scoreAvatarAgainstSource({ apiKey, validatorModel, sourceBase64, generatedDataUrl }) {
  try {
    const verdict = await performIdentityValidation({
      apiKey,
      validatorModel,
      baseAvatarBase64: sourceBase64,
      generatedImageDataUrl: generatedDataUrl,
      threshold: 1, // threshold unused here; we read confidence directly
    });
    return { confidence: verdict.confidence, samePerson: verdict.samePerson, reason: verdict.reason, scoringFailed: false };
  } catch (e) {
    console.warn('⚠️ Avatar identity scoring failed, treating as 0:', e?.message);
    return { confidence: 0, samePerson: false, reason: 'scoring_failed', scoringFailed: true };
  }
}
```

- [ ] **Step 3: Read the new env knobs at the top of the handler**

In the `serve` handler env block (after index.ts:984), add:

```ts
  const AVATAR_IDENTITY_THRESHOLD = (() => {
    const raw = Number(Deno.env.get('GEMINI_AVATAR_IDENTITY_THRESHOLD'));
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.85;
  })();
  const AVATAR_MAX_RETRIES = (() => {
    const raw = Number(Deno.env.get('GEMINI_AVATAR_MAX_RETRIES'));
    return Number.isFinite(raw) ? Math.max(0, Math.min(3, Math.round(raw))) : 1;
  })();
```

- [ ] **Step 4: Rewrite the create_avatar generation section with multi-photo + retry loop**

In the `create_avatar` block, after `photoBase64` is resolved (index.ts:1101-1107), add side/back fetch and build the parts array. Replace the single-call section (index.ts:1108, and 1136-1152) with:

```ts
      const userImagePart = createImagePart(photoBase64);
      const { sidePhotoUrl, backPhotoUrl } = body;
      const additionalParts = [];
      for (const [label, url] of [['side', sidePhotoUrl], ['back', backPhotoUrl]]) {
        if (!url) continue;
        try {
          additionalParts.push(createImagePart(await urlToBase64(url)));
        } catch (e) {
          console.warn(`⚠️ Optional ${label} reference fetch failed, skipping:`, e?.message);
        }
      }
      const hasAdditionalViews = additionalParts.length > 0;
```

(Keep the existing profile fetch + `avatarSourceAnalysis` + `gender` resolution at index.ts:1109-1132.)

Then replace the prompt build + single Gemini call (index.ts:1136-1152) with the retry loop:

```ts
      const prompt = buildAvatarPrompt(gender, body.modelPrompt, avatarSourceAnalysis, hasAdditionalViews);
      console.log('🧾 Final avatar prompt preview:', prompt.substring(0, 120) + '...');

      const validatorModel = (Deno.env.get('GEMINI_IDENTITY_VALIDATOR_MODEL') || 'gemini-2.5-flash').trim();
      let bestImageData = null;
      let bestScore = -1;
      let bestScoringMeta = null;
      let attemptCount = 0;
      for (let attempt = 0; attempt <= AVATAR_MAX_RETRIES; attempt++) {
        attemptCount = attempt + 1;
        const geminiResp = await callGeminiAPI([
          userImagePart,
          ...additionalParts,
          { text: prompt }
        ], geminiApiKey, DEFAULT_AVATAR_MODEL, {
          responseModalities: ['IMAGE'],
          candidateCount: 1,
          temperature: 0.1,
          aspectRatio: '2:3',
          imageSize: AVATAR_IMAGE_SIZE
        });
        const candidateImageData = extractFinalImageFromResponse(geminiResp);
        const score = await scoreAvatarAgainstSource({
          apiKey: geminiApiKey,
          validatorModel,
          sourceBase64: photoBase64,
          generatedDataUrl: candidateImageData
        });
        console.log(`🧮 Avatar attempt ${attemptCount} score:`, score.confidence, 'failed:', score.scoringFailed);
        if (score.confidence > bestScore) {
          bestScore = score.confidence;
          bestImageData = candidateImageData;
          bestScoringMeta = score;
        }
        if (score.confidence >= AVATAR_IDENTITY_THRESHOLD) break;
      }
      const avatarImageData = bestImageData;
      if (!avatarImageData) {
        throw new Error('Avatar generation produced no usable image');
      }
```

- [ ] **Step 5: Persist audit fields in the user_avatars insert**

Update the insert (index.ts:1169-1183) to add `original_image_url` and the new metadata:

```ts
      const { data: avatarData, error: dbError } = await supabase.from('user_avatars').insert({
        user_id: userId,
        avatar_url: publicUrl,
        original_image_url: userPhotoUrl || null,
        avatar_type: 'ai_generated',
        is_primary: false,
        processing_status: 'completed',
        gemini_model_used: DEFAULT_AVATAR_MODEL,
        enhancement_metadata: {
          avatar_source_analysis: avatarSourceAnalysis,
          profile_gender: profile?.gender ?? null,
          resolved_prompt_gender: gender,
          avatar_analysis_model: AVATAR_ANALYSIS_MODEL,
          avatar_image_size: AVATAR_IMAGE_SIZE,
          prompt_version: AVATAR_PROMPT_VERSION,
          identity_score: bestScore >= 0 ? bestScore : null,
          identity_threshold: AVATAR_IDENTITY_THRESHOLD,
          identity_scoring_failed: bestScoringMeta?.scoringFailed ?? false,
          attempt_count: attemptCount,
          side_photo_url: body.sidePhotoUrl || null,
          back_photo_url: body.backPhotoUrl || null,
        }
      }).select().single();
```

Note: `userPhotoUrl` is the variable already destructured at index.ts:1095. Confirm it is in scope where the insert runs (it is — same operation block).

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors vs. baseline for index.ts.

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "feat(avatar): multi-photo refs, verified image config, retry-on-fail scoring, audit persist

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 6: Client UI — no-crop pickers, pass side/back, warn-only gate, white canvas

**Files:**
- Modify: `src/components/screens/VirtualChangingRoomScreen.tsx` — camera/library pickers (`:2513-2518`, `:2542-2547`), `handlePhotosUploaded` (`:2721-2753`), canvas container styles (`:3752`, `:3607/3647/3659` `#F3F3F3`, `:3841`/`:3545`/`:3841` `#f5f5f5`).

- [ ] **Step 1: Remove forced crop from both pickers**

Change both `launchCameraAsync` (2513) and `launchImageLibraryAsync` (2542) option objects:

```ts
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.9,
        });
```

```ts
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.9,
        });
```

(Removed `aspect: [3,4]`; raised quality 0.8→0.9 for the identity-critical source.)

- [ ] **Step 2: Pass side/back through handlePhotosUploaded**

In `handlePhotosUploaded` (2741-2753), replace the front-only call:

```ts
      const frontImage = photos.front;
      if (!frontImage) {
        throw new Error('Front view image is required');
      }

      const result = await virtualTryOnService.createAvatar({
        imageUri: frontImage,
        sideImageUri: photos.side,
        backImageUri: photos.back,
        avatarType: 'custom'
      });
```

- [ ] **Step 3: Wire the quality gate as warn-only**

`processAvatarCreation` (2560) does not currently surface the gate. Add a non-blocking warn before `createAvatar`. Add ONE import (the `supabaseEdgeFunctionService` singleton is ALREADY imported at line 77 and has the `analyzeAvatarSource` method — do NOT re-import it; only add the gate helper):

```ts
import { getAvatarSourceQualityGate } from '../tryOn/avatarAnalysisState';
```

Inside `processAvatarCreation`, before the `virtualTryOnService.createAvatar` call (2574), insert the analysis + warn. NOTE: `analyzeAvatarSource` lives on `supabaseEdgeFunctionService` (NOT `virtualTryOnService`), takes `{ imageUri, userId }`, and returns `{ avatarSourceAnalysis, ... }`:

```ts
        try {
          const analysisResult = await supabaseEdgeFunctionService.analyzeAvatarSource({ imageUri, userId });
          const gate = getAvatarSourceQualityGate(analysisResult.avatarSourceAnalysis, 0);
          if (gate.severity !== 'pass' && gate.message) {
            // Warn-only: inform but never block
            Alert.alert('Photo tip', gate.message, [{ text: 'Continue anyway' }]);
          }
        } catch (e) {
          console.warn('Avatar source analysis (warn-only) failed, proceeding:', e);
        }
```

This double-uploads the source (gate analysis uploads, then `createAvatar` uploads again). Acceptable for warn-only correctness this round; an optimization to pass the already-uploaded URL through is a possible follow-up, not part of this plan.

- [ ] **Step 4: White canvas containers**

Change the avatar/result display container backgrounds from grey to white. The canvas backdrop is `#f5f5f5` at line 3752 (comment "Light neutral background like your image") — change to `#FFFFFF`. Leave unrelated `#F3F3F3` chrome (buttons/pills) alone; only change containers that sit directly BEHIND the avatar/try-on image. During execution, confirm which style is the image backdrop by reading the JSX that wraps `styles.modelImage`/`styles.avatarImage` and change only that container's `backgroundColor`.

```ts
    backgroundColor: '#FFFFFF', // floating canvas behind avatar/try-on image
```

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/screens/VirtualChangingRoomScreen.tsx
git commit -m "feat(avatar): no-crop source pickers, side/back passthrough, warn-only gate, white canvas

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 7: Full test pass + deploy + manual device verification

**Files:** none (verification)

- [ ] **Step 1: Run the full avatar-related test suite**

Run: `npm test -- --runInBand avatar-analysis.test.ts avatarAnalysisState.test.ts tryon-helpers.test.ts`
Expected: all suites pass (baseline was 3 suites / 35 tests; new outfit + fragment tests add assertions).

- [ ] **Step 2: Type-check whole project**

Run: `npx tsc --noEmit`
Expected: no new errors vs. baseline.

- [ ] **Step 3: Deploy the edge function**

Run: `supabase functions deploy gemini-virtual-tryon`
Expected: deploy succeeds. (Secrets already set to `gemini-3-pro-image`.)

- [ ] **Step 4: Device manual checks (record results)**

- Camera + library no longer force a crop; full photo is used.
- Create avatar from front-only → completes; face + body resemblance acceptable.
- Create avatar with front + side → completes; verify body proportions improved vs front-only.
- Women's figure: waist/hip/shoulder proportions preserved, not slimmed into a mannequin.
- Avatar background is pure white and visually matches the try-on canvas (no grey frame).
- Upload a deliberately weak photo (dim / upper-body) → warn banner appears, generation still proceeds.
- In Supabase, confirm the new `user_avatars` row has `original_image_url` populated and `enhancement_metadata.identity_score`, `prompt_version`, `attempt_count` present.

- [ ] **Step 5: Final commit (any doc/notes updates only)**

```bash
git add -A
git commit -m "chore(avatar): overhaul verification notes" || echo "nothing to commit"
```

---

## Notes for the implementer

- **Dirty worktree:** this branch (`my-current-work`) has many unrelated modified files. Stage ONLY the files listed per task. Never `git add -A` except the final no-op notes commit.
- **Deno vs jest:** `index.ts` uses Deno imports and is NOT run by jest. Its correctness is verified by `npx tsc --noEmit` (no new errors) + device testing. Only pure helpers in `avatar-analysis.ts` get unit tests.
- **Baseline tsc errors:** run `npx tsc --noEmit` BEFORE starting and save the output; "no new errors" means the diff against this baseline is empty.
- **Cost:** every avatar now costs 1–2 Pro generations + 1–2 validator calls. Retry only fires when the first attempt scores below `GEMINI_AVATAR_IDENTITY_THRESHOLD` (default 0.85).
