# Try-On Identity Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop Gemini try-on from drifting the user's face and body toward a generic fashion-model default, by (1) sending a face-dominant identity reference image into every try-on pass and (2) adding emphatic face + body fidelity clauses to the try-on prompts.

**Architecture:** Avatar creation runs on OpenAI `gpt-image-2` (1024×1536) and try-on runs on Gemini, so the stored avatar is the only identity signal Gemini sees — and in a full-body avatar the face is ~80px wide, forcing Gemini to invent facial detail from its own prior. The fix threads a higher-detail face reference (the face selfie captured at avatar creation, falling back to the original source photo) into the Gemini parts array as image #2 of every try-on pass, and adds two exported fidelity clause constants to `buildTryOnPrompt` (all passes) plus a body clause to `buildTryOnVariationPrompt`. All changes are server-side in the `gemini-virtual-tryon` edge function; no client changes.

**Tech Stack:** Supabase Edge Function (Deno, `supabase/functions/gemini-virtual-tryon/`), Jest for helper tests, Supabase CLI for deploy.

## Global Constraints

- The worktree is dirty with unrelated widget/avatar work. **Only ever `git add` the exact files named in each task** — never `git add -A` / `git add .`.
- Work on a new branch created in Task 1 Step 0: `feat/tryon-identity-fidelity` (stacked on current HEAD of `feat/android-daily-fit-widget`; do NOT switch to `main`, it is ~2k lines stale for this area).
- **Ordinal parity invariant**: the image parts array built in `index.ts` (`executeTryOnPass`) must match the ordinal numbering produced by `buildTryOnPrompt` exactly: avatar (1), optional face reference (2), then per garment: primary, then optional fit reference. Any change to one side must change the other.
- Face-reference fetch must be **non-fatal**: if the URL is missing/stale, the try-on proceeds exactly as today (single identity reference). Copy the fit-reference try/catch pattern at `index.ts:1036-1044`.
- Prompt-clause lesson from the avatar overhaul (avatar-v4): every added clause dilutes the others. Keep the two new clauses focused and emphatic; do not add other prompt text.
- Helper tests run via `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`. `index.ts` has no unit harness; its wiring is verified by the helper tests (ordinals), a full `npm test` regression run, deploy, and device verification.
- Deploy with `npx supabase functions deploy gemini-virtual-tryon` (auth token available via `.env.local`, established in prior sessions).

## File Structure

| File | Responsibility |
|---|---|
| `supabase/functions/gemini-virtual-tryon/tryon-helpers.ts` | Modify: new exported clause constants; `buildTryOnPrompt` gains `hasFaceReference` param + face-reference role line + fidelity clauses; `buildTryOnVariationPrompt` gains body clause |
| `supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts` | Modify: new tests for clauses, face-ref ordinals, variation body clause |
| `supabase/functions/gemini-virtual-tryon/index.ts` | Modify: persist `face_photo_url` at avatar insert; resolve + fetch face reference in `virtual_tryon` handler; thread through `processVirtualTryOnJob` → `executeTryOnPass` → Gemini parts array |

---

### Task 1: Fidelity clauses + face-reference support in `buildTryOnPrompt`

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/tryon-helpers.ts` (clause constants near top; `buildTryOnPrompt` at ~line 474)
- Test: `supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `export const TRYON_FACE_FIDELITY_CLAUSE: string`, `export const TRYON_BODY_FIDELITY_CLAUSE: string`, and `buildTryOnPrompt` accepting a new optional `hasFaceReference?: boolean` field on its existing single options argument. Task 4 relies on `hasFaceReference`; Task 2 relies on `TRYON_BODY_FIDELITY_CLAUSE`.

- [ ] **Step 0: Create the working branch**

```bash
cd /Users/ifyodia/colorsoflife
git checkout -b feat/tryon-identity-fidelity
```

- [ ] **Step 1: Write the failing tests**

Add to the `describe('try-on helpers', ...)` block in `tryon-helpers.test.ts` (after the existing `buildTryOnPrompt` tests, around line 135):

```ts
  it('adds face and body fidelity clauses to every try-on prompt', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Black Mini Dress' }],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('FACE FIDELITY:');
    expect(prompt).toContain('BODY FIDELITY:');
    // The novel body-inference rule: newly exposed limbs keep the covered volume.
    expect(prompt).toContain('render those limbs at the volume the covered silhouette implies');
    expect(prompt).toContain('Do not slim the body, narrow the hips, thin the legs');
    expect(prompt).toContain('do not make the person look more conventionally attractive');
  });

  it('describes the face identity reference as image 2 and shifts garment ordinals when present', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'top', name: 'White Shirt' },
        { category: 'bottom', name: 'Tailored Trousers' },
      ],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
      hasFaceReference: true,
    });

    expect(prompt).toContain('The second image is a close-up identity reference of the SAME person');
    expect(prompt).toContain('Ignore its clothing, background, lighting, pose, framing, and hair styling');
    // Garment ordinals shift by one: bottom sorts before top.
    expect(prompt).toContain('The third image is garment reference 1: bottom.');
    expect(prompt).toContain('The fourth image is garment reference 2: top.');
  });

  it('keeps fit-reference ordinals correct when a face reference is also present', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Swirl Maxi Dress', hasReferenceImage: true, referenceRole: 'fit_reference' },
      ],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
      hasFaceReference: true,
    });

    // 1 = avatar, 2 = face reference, 3 = flat garment, 4 = fit reference.
    expect(prompt).toContain('The third image is garment reference 1: dress, shown flat.');
    expect(prompt).toContain('The fourth image shows the SAME dress worn on a real body.');
  });

  it('does not mention a face reference when none is provided', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'top', name: 'White Shirt' }],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).not.toContain('close-up identity reference');
    expect(prompt).toContain('The second image is garment reference 1: top.');
  });
```

- [ ] **Step 2: Run tests to verify the new ones fail**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
Expected: the 4 new tests FAIL (missing `FACE FIDELITY:` text, missing face-reference line); all pre-existing tests still PASS.

- [ ] **Step 3: Implement the clauses and prompt changes**

In `tryon-helpers.ts`, add the two constants directly after the `REALISTIC_FULL_BODY_COMPOSITION` constant (~line 92):

```ts
export const TRYON_FACE_FIDELITY_CLAUSE =
  'FACE FIDELITY: The output face must be a near-identical match to the person in the first image. ' +
  'Preserve the exact facial geometry — jawline width, cheek fullness, eye shape and spacing, eyebrow shape, ' +
  'nose shape, lip shape and fullness — and the same expression and skin tone. Do not slim, narrow, sculpt, ' +
  'restyle, or beautify the face, and do not make the person look more conventionally attractive or more like ' +
  'a generic fashion model.';

export const TRYON_BODY_FIDELITY_CLAUSE =
  'BODY FIDELITY: Preserve the person\'s exact body proportions from the first image — shoulder width, bust, ' +
  'waist, hip width, thigh and calf volume, and overall body type. Where a new garment exposes skin that was ' +
  'covered in the first image (for example bare legs under a dress or skirt, or bare arms), render those limbs ' +
  'at the volume the covered silhouette implies — the hips and thighs must stay as full as the first image shows. ' +
  'Do not slim the body, narrow the hips, thin the legs, or reshape the person toward a standard fashion-model body.';
```

In `buildTryOnPrompt` (~line 474), make three changes:

**(a)** Add the new field to the options parameter type and destructuring:

```ts
export function buildTryOnPrompt({
  garments,
  baseFrame,
  passIndex,
  passCount,
  baseImageRole,
  poseDirective,
  hasFaceReference,
}: {
  garments: TryOnGarmentInput[];
  baseFrame: { width: number; height: number };
  passIndex: number;
  passCount: number;
  baseImageRole: 'avatar_reference' | 'tryon_canvas';
  poseDirective?: string | null;
  hasFaceReference?: boolean;
}): string {
```

**(b)** Directly after the `baseImageLine` const, add the face-reference role line and change the image cursor start (replace the existing `let imageCursor = 1; // avatar consumes position 1` line):

```ts
  // Optional close-up identity reference. When present it occupies image
  // position 2, directly after the avatar, and every garment ordinal shifts
  // by one. Must stay in lockstep with the parts array in index.ts
  // executeTryOnPass (avatar, face reference, then garments).
  const faceReferenceLine = hasFaceReference
    ? '\n- The second image is a close-up identity reference of the SAME person as the first image. Use it ONLY to lock facial identity: copy the exact facial features, face shape, expression, and skin tone from this image at higher fidelity than the first image can show. Ignore its clothing, background, lighting, pose, framing, and hair styling — those all come from the first image and the garment references.'
    : '';

  let imageCursor = hasFaceReference ? 2 : 1; // avatar is 1; face reference (when present) is 2
```

**(c)** Wire both additions into the returned template. The `Image roles:` block gains the face line, and the `Editing requirements:` block gains the two clauses directly after `${identityPreservationLine}`:

```ts
  return `You are an expert virtual try-on image editor.

${passNarrative}

Image roles:
- ${baseImageLine}${faceReferenceLine}
${garmentRoleLines}

Editing requirements:
- Put the garments from the garment reference images onto the person in the first image.
${identityPreservationLine}
- ${TRYON_FACE_FIDELITY_CLAUSE}
- ${TRYON_BODY_FIDELITY_CLAUSE}
- Preserve any garment already visible in the first image unless it is explicitly replaced by a garment reference in this pass.
- Same-category garment references are replacements, not overlays: tops replace tops, bottoms replace bottoms, dresses replace both top and bottom, shoes replace shoes, and outfit sets replace every covered base garment.
- Output must match the first image dimensions exactly: ${baseFrame.width}x${baseFrame.height}. Do not rotate or change aspect ratio.
- Maintain photorealistic texture, seams, folds, drape, shadows, and lighting continuity.
- Layer garments in this exact order when relevant: outfit_set -> dress -> bottom -> top -> outerwear -> shoes -> bag/accessory.
- For this pass, the garments to apply are: ${passItemList}.
- Stable layer order for the garments in this pass: ${layerSequence}.
- Do not invent extra accessories, extra garments, or alternate body parts.${poseBlock}

${REALISTIC_FULL_BODY_COMPOSITION}

- Return only the final edited image. No text.`;
```

(Everything outside the shown lines is unchanged — only `${faceReferenceLine}` and the two clause bullets are new.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
Expected: ALL tests pass, including the 4 new ones and every pre-existing ordinal test (they must not shift when `hasFaceReference` is absent).

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/tryon-helpers.ts supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts
git commit -m "feat(tryon): face/body fidelity clauses + face identity reference slot in try-on prompt"
```

---

### Task 2: Body fidelity clause in `buildTryOnVariationPrompt`

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/tryon-helpers.ts` (`buildTryOnVariationPrompt`, ~line 581)
- Test: `supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`

**Interfaces:**
- Consumes: `TRYON_BODY_FIDELITY_CLAUSE` from Task 1 (same file).
- Produces: no new exports; variation prompts now carry the body clause.

Rationale: variations (pose/scene/angle/color) regenerate the person from a try-on result, so they can slim the body the same way. The face is already present at full detail in the base image, so only the body clause is added — rule 1 ("identity MUST remain 100% identical") already covers the face, and per the clause-dilution lesson we add the minimum.

- [ ] **Step 1: Write the failing test**

Add to `tryon-helpers.test.ts` next to the existing `buildTryOnVariationPrompt` tests:

```ts
  it('includes the body fidelity clause in variation prompts', () => {
    const prompt = buildTryOnVariationPrompt({ targetPose: 'hands in pockets' });

    expect(prompt).toContain('BODY FIDELITY:');
    expect(prompt).toContain('Do not slim the body, narrow the hips, thin the legs');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
Expected: the new test FAILS (clause absent from variation prompt).

- [ ] **Step 3: Implement**

In `buildTryOnVariationPrompt`, extend the `**CRITICAL PRESERVATION RULES:**` list with a 5th rule (currently rules 1–4 end at `4. Preserve all garment graphics, logos, textures, and patterns`):

```ts
**CRITICAL PRESERVATION RULES:**
1. The person's identity MUST remain 100% identical
2. All clothing items, patterns, and details MUST stay exactly the same (unless color change specified)
3. Maintain the exact garment fit and style
4. Preserve all garment graphics, logos, textures, and patterns
5. ${TRYON_BODY_FIDELITY_CLAUSE}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
Expected: ALL tests pass.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/tryon-helpers.ts supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts
git commit -m "feat(tryon): body fidelity clause in variation prompts"
```

---

### Task 3: Persist `face_photo_url` at avatar creation

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts` (avatar insert, ~line 1416–1441)

**Interfaces:**
- Consumes: `body.facePhotoUrl` (already destructured at index.ts:1340 and used for OpenAI generation, but never persisted).
- Produces: `user_avatars.enhancement_metadata.face_photo_url: string | null` — Task 4 reads this as the preferred face-reference source. No schema migration needed: `enhancement_metadata` is an existing JSONB column and side/back URLs are already stored the same way.

- [ ] **Step 1: Add the field to the insert**

In the `user_avatars` insert's `enhancement_metadata` object (index.ts ~line 1438, next to the existing side/back lines), change:

```ts
          side_photo_url: body.sidePhotoUrl || null,
          back_photo_url: body.backPhotoUrl || null,
```

to:

```ts
          side_photo_url: body.sidePhotoUrl || null,
          back_photo_url: body.backPhotoUrl || null,
          face_photo_url: body.facePhotoUrl || null,
```

- [ ] **Step 2: Verify no regressions**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon`
Expected: all tests pass (this file has no unit harness; this run guards the helpers and the openai-avatar/avatar-analysis suites).

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "feat(avatar): persist face selfie URL in avatar enhancement_metadata"
```

---

### Task 4: Thread the face reference through the try-on job

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts`:
  - `virtual_tryon` handler (~line 1525–1672): widen the avatar select, resolve + fetch the face reference, pass it down, record it in request metadata
  - `processVirtualTryOnJob` (~line 756): accept + forward `faceReferenceBase64`
  - `executeTryOnPass` (~line 991): accept `faceReferenceBase64`, insert the image part at position 2, set `hasFaceReference` on `buildTryOnPrompt`

**Interfaces:**
- Consumes: `buildTryOnPrompt`'s `hasFaceReference?: boolean` (Task 1); `enhancement_metadata.face_photo_url` (Task 3); existing `urlToBase64(url)` (throws on failure) and `createImagePart(base64)` helpers in index.ts.
- Produces: every Gemini try-on pass call sends parts as `[avatar, faceReference?, ...garmentParts, prompt]`. `request_metadata.faceReference: { source: 'face_photo' | 'original_photo', attached: boolean } | null` appears in `virtual_tryon_results.processing_metadata` for debugging.

- [ ] **Step 1: Resolve and fetch the face reference in the `virtual_tryon` handler**

Widen the select (index.ts ~line 1526) from:

```ts
      const { data: avatarData, error: avatarError } = await supabase.from('user_avatars').select('avatar_url').eq('id', avatarId).single();
```

to:

```ts
      const { data: avatarData, error: avatarError } = await supabase.from('user_avatars').select('avatar_url, original_image_url, enhancement_metadata').eq('id', avatarId).single();
```

Directly after `const identityReferenceBase64 = await urlToBase64(identityReferenceUrl);` (~line 1537), add:

```ts
      // Optional close-up identity reference for face fidelity. The stored
      // avatar is full-body, so the face is only ~80px wide — too small for
      // Gemini to copy facial detail from. Prefer the dedicated face selfie
      // captured at avatar creation; fall back to the original source photo.
      // Fetch failures are NON-FATAL: the try-on degrades to today's
      // single-reference behavior instead of failing.
      const facePhotoUrl = avatarData.enhancement_metadata?.face_photo_url || null;
      const faceReferenceUrl = facePhotoUrl || avatarData.original_image_url || null;
      const faceReferenceSource = facePhotoUrl ? 'face_photo' : (avatarData.original_image_url ? 'original_photo' : null);
      let faceReferenceBase64 = null;
      if (faceReferenceUrl) {
        try {
          faceReferenceBase64 = await urlToBase64(faceReferenceUrl);
          console.log('🧬 Face identity reference attached:', { source: faceReferenceSource });
        } catch (faceReferenceError) {
          console.warn('⚠️ Face identity reference unavailable, continuing without it:', faceReferenceError?.message || faceReferenceError);
        }
      }
      const faceReferenceMetadata = faceReferenceSource
        ? { source: faceReferenceSource, attached: !!faceReferenceBase64 }
        : null;
```

- [ ] **Step 2: Record it in both request-metadata build sites and pass it to the job**

In the `buildQueuedTryOnMetadata` call's `requestMetadata` (~line 1630), change:

```ts
          requestMetadata: {
            ...(body.requestMetadata || {}),
            modelRouting: tryonModelRouting,
          },
```

to:

```ts
          requestMetadata: {
            ...(body.requestMetadata || {}),
            modelRouting: tryonModelRouting,
            faceReference: faceReferenceMetadata,
          },
```

In the `processVirtualTryOnJob({...})` call (~line 1643), add the new argument after `identityReferenceBase64,` and mirror the metadata change in its `requestMetadata`:

```ts
        identityReferenceBase64,
        faceReferenceBase64,
```

and:

```ts
        requestMetadata: {
          ...(body.requestMetadata || {}),
          modelRouting: tryonModelRouting,
          poseDirective,
          faceReference: faceReferenceMetadata,
        },
```

- [ ] **Step 3: Forward through `processVirtualTryOnJob` into each pass**

Add `faceReferenceBase64,` to the destructured parameter list of `processVirtualTryOnJob` (after `identityReferenceBase64,` at ~line 769), and inside the pass loop add it to the `executeTryOnPass` call (after `identityReferenceBase64,` at ~line 808):

```ts
        identityReferenceBase64,
        faceReferenceBase64,
```

- [ ] **Step 4: Attach the image part and prompt flag in `executeTryOnPass`**

Add `faceReferenceBase64,` to the destructured parameter list of `executeTryOnPass` (after `identityReferenceBase64,` at ~line 999).

Update the `buildTryOnPrompt` call (~line 1069):

```ts
  const prompt = buildTryOnPrompt({
    garments: garmentInputs,
    baseFrame,
    passIndex,
    passCount,
    baseImageRole,
    poseDirective,
    hasFaceReference: !!faceReferenceBase64
  });
```

Update the `callGeminiAPI` parts array (~line 1084) — the face part MUST sit between the avatar and the garments to satisfy the ordinal parity invariant:

```ts
  const geminiResp = await callGeminiAPI([
    createImagePart(baseImageData),
    // Position 2 when present: close-up identity reference. Order must match
    // the ordinals produced by buildTryOnPrompt exactly.
    ...(faceReferenceBase64 ? [createImagePart(faceReferenceBase64)] : []),
    ...garmentParts,
    {
      text: prompt
    }
  ], apiKey, model, {
```

(The options object after the array is unchanged.)

- [ ] **Step 5: Verify no regressions**

Run: `npm test -- --runInBand supabase/functions/gemini-virtual-tryon`
Expected: all tests pass.

Then sanity-check the wiring is complete and symmetric:

Run: `grep -n "faceReferenceBase64\|hasFaceReference\|face_photo_url" supabase/functions/gemini-virtual-tryon/index.ts`
Expected hits in all four places: avatar insert (Task 3), `virtual_tryon` handler resolution, `processVirtualTryOnJob` param + pass call, `executeTryOnPass` param + parts array + `buildTryOnPrompt` call.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "feat(tryon): attach face identity reference image to every Gemini try-on pass"
```

---

### Task 5: Full regression run, deploy, and device verification

**Files:**
- No new edits (fix-forward only if verification fails).

**Interfaces:**
- Consumes: everything above.
- Produces: deployed `gemini-virtual-tryon` with identity fidelity live.

- [ ] **Step 1: Full test suite**

Run: `npm test -- --runInBand`
Expected: same pass/fail profile as before this work (no new failures; the pre-existing `chatSessionService`/`subscription` exclusions still apply via jest config).

- [ ] **Step 2: Deploy the edge function**

```bash
cd /Users/ifyodia/colorsoflife
npx supabase functions deploy gemini-virtual-tryon
```

Expected: deploy succeeds and prints the new version number. If auth fails, source the token from `.env.local` (pattern established in prior deploys: `SUPABASE_ACCESS_TOKEN` in `.env.local`, project ref `jiwiclemrwjojoewmcnc`).

- [ ] **Step 3: Confirm the face reference is being attached in production**

Run one try-on from the app (any single garment), then check the function logs for the marker line:

Expected log: `🧬 Face identity reference attached: { source: "face_photo" }` (or `original_photo` for avatars created before the face slot existed). Also confirm the resulting `virtual_tryon_results.processing_metadata.request_metadata.faceReference` row shows `{ source, attached: true }`.

If the log shows the warn line (`⚠️ Face identity reference unavailable`) instead, the avatar row has neither `face_photo_url` nor `original_image_url` — behavior is unchanged from today for that avatar; recreate the avatar to pick up the new persistence.

- [ ] **Step 4: Device verification (the actual acceptance test)**

On a physical device with the live test account, re-run the same scenario that exposed the bug:

1. Try on a **mini dress** (exposes legs the avatar has covered).
2. Compare result vs the avatar: hip width and thigh volume should match the avatar, not slim down; the face should match the avatar's face (jawline width, cheek fullness), not a narrower model face.
3. Run one **pose variation** on the result and confirm the body proportions survive the re-pose.

Expected: visible improvement on both face match and body proportions vs the screenshots from 2026-07-11. This is generative output — perfection isn't the bar; "clearly the same person and same body" is.

- [ ] **Step 5: Record the outcome**

Note pass/fail per check in the session summary. Known residual risk if face still drifts: the fallback `original_photo` may itself be a low-res angled selfie (the exact limitation that motivated the face-selfie slot in the avatar overhaul) — the remaining lever is prompting users to add a clear face selfie, not more prompt text.

---

## Deferred (explicitly out of scope)

- Face reference for the `generate_variation` operation (variations start from a completed try-on image where the face is already rendered; add only if device tests show variation-specific face drift).
- Passing the face reference into `performIdentityValidation` (validator currently compares against the avatar only).
- Client-side changes of any kind.
