# Try-On Result Modal: Edit-in-Canvas + Video-to-Settings

**Date:** 2026-06-29
**Status:** Approved design, ready for implementation plan
**Branch:** my-current-work

## Problem

The try-on result modal (`TryOnResultModal`, opened from a saved result in ProfileScreen)
exposes a right-side action rail: **[save, share, delete, 💬 chat, ▶ video]**.

Two issues:

1. The 💬 chat button routes to the Chat tab to *talk about* the tried-on item. The user
   instead wants to **continue editing the look in the try-on canvas** (apply more
   pose/scene/color/garment changes on top of the current result).
2. The ▶ "Bring to Life" video button lives on the result modal. The user wants video
   **generation** moved into the canvas's Avatar Settings panel, next to the Scene and
   Pose controls.

## Goals

- Replace the 💬 chat-about-item action with an **"Edit in canvas"** action that loads the
  result into the try-on canvas in composite mode (new edits layer on top).
- Move video **generation** to the Avatar Settings panel in the canvas, gated on having a
  result to animate.
- Keep video **playback** of an already-generated video in the modal (only the generate
  button moves).
- Share the video flow between modal-playback and canvas-generation via one hook — no
  duplicated logic.

## Non-Goals

- No change to the save / share / delete actions.
- No change to how try-ons are generated or how variations (pose/scene/color) work.
- No new navigation surface; reuse the existing tab navigator and route-param patterns.

## Key Findings From the Codebase

These were verified against the current code and de-risk the implementation:

1. **`onReturnToCanvas?: (result: TryOnResult) => void` already exists** as a declared but
   **unwired** prop on `TryOnResultModal` (interface line ~55, destructured line ~69, never
   rendered or passed). This is leftover scaffolding for exactly this feature. We will wire
   the existing prop rather than invent a new name.

2. **`handleTryOnResult(result)` in `VirtualChangingRoomScreen`** (line ~1803) is the exact
   entry point for loading a result onto the canvas: it sets `canvasTryOnResult` +
   `tryOnResults`, marks `tryOnStep = 'complete'`, and the result renders editable.

3. **Composite mode is automatic.** Line ~2058: `isComposite = !!canvasTryOnResult?.result_image_url`.
   Once a result is loaded into `canvasTryOnResult`, the next generation layers on top. This
   is precisely the "keep editing on top" behavior. No new state needed.

4. **The `TryOn` route already carries deep-link params** (`product`, `garment`,
   `preparation`) consumed by a ref-guarded effect. We add `editResult` + `editNonce` the
   same way (mirrors the `openSubscription` nonce pattern added earlier this session).

5. **The video flow is self-contained in the modal** (`handleBringToLife`, ~lines 331-430):
   calls `virtualTryOnService.generateVideoForResult(resultId, VideoGenerationOptions)`, then
   `pollVideoGeneration(resultId)`, owns `isGeneratingVideo` + progress state, handles
   `VIDEO_ALREADY_EXISTS`, and detects the HTTP 402 Pro-gate (regex `/pro feature|video pack|upgrade/i`)
   to route to upgrade. The canvas has **none** of this state today.

6. **Service signatures (exact):**
   - `generateVideoForResult(tryOnResultId: string, options: VideoGenerationOptions): Promise<{ success: boolean; message: string; error?: string }>`
   - `pollVideoGeneration(tryOnResultId: string, maxAttempts = 60): Promise<TryOnResult | null>`
   - `VideoGenerationOptions = { variationId?, variationType?, variationValue?, variationLabel?, imageUrl?, originalImageUrl?, prompt?, sceneDescription?, targetGender? }`

7. **The canvas already imports `Video` from `expo-av`** (playback) and has its own
   `availableLayers` / `canvasTryOnResult` state. It does NOT have `activeVariationId` or any
   video-generation state — the hook owns generation state.

## Design

### Part A — 💬 chat → "Edit in canvas"

**Behavior:** tapping the rail button (formerly chat) closes the modal, switches to the Try On
tab, loads the result onto the canvas, and lets the user keep editing on top (composite).

**Changes:**

- **`src/types/navigation.ts`** — extend the `TryOn` route params:
  ```ts
  TryOn: {
    product?: TryOnProductDeepLink;
    garment?: TryOnGarmentDeepLink;
    preparation?: GarmentPreparationRequest;
    editResult?: TryOnResult;   // load this saved result onto the canvas for further editing
    editNonce?: number;          // one-shot trigger so repeated taps re-fire
  } | undefined;
  ```

- **`src/components/screens/ProfileScreen.tsx`** — rename `handleChatWithItem` →
  `handleEditInCanvas`. Body: close the modal, then
  `navigation.navigate('Main', { screen: 'TryOn', params: { editResult: result, editNonce: Date.now() } })`.
  Pass it to the modal as `onReturnToCanvas={handleEditInCanvas}` (using the existing prop).

- **`src/components/screens/VirtualChangingRoomScreen.tsx`** — add a ref-guarded effect:
  ```ts
  const consumedEditNonceRef = useRef<number | null>(null);
  useEffect(() => {
    const params = tryOnRoute.params;
    const nonce = params?.editNonce;
    if (typeof nonce !== 'number' || !params?.editResult) return;
    if (consumedEditNonceRef.current === nonce) return;
    consumedEditNonceRef.current = nonce;
    handleTryOnResult(params.editResult);   // existing loader; sets canvasTryOnResult, step=complete
  }, [tryOnRoute.params?.editNonce]);
  ```
  No other canvas change for Part A — composite editing already works once `canvasTryOnResult`
  is set.

- **`src/components/ui/TryOnResultModal.tsx`** — rewire the rail button currently using
  `MessageCircle` + `onNavigateToChat`:
  - `onPress` → `if (tryOnResult && onReturnToCanvas) { onReturnToCanvas(tryOnResult); onClose('dismiss'); }`
  - icon → an edit icon (`Wand2` from lucide-react-native; falls back to `Pencil` if preferred).
  - `disabled={!onReturnToCanvas}`.
  - Remove the now-unused `onNavigateToChat` prop from the interface and destructuring.

- **`ProfileScreen.tsx` cleanup** — stop passing `onNavigateToChat`. The old chat-navigation
  body (navigate to Search with `tryOnContext`) is removed since chat-about-item is gone from
  this modal.

### Part B — ▶ video generation → Avatar Settings

**New hook: `src/components/tryOn/useBringToLife.ts`**

Owns the entire video-generation flow extracted verbatim from the modal's `handleBringToLife`:

```ts
interface UseBringToLifeArgs {
  onUpgrade?: () => void;          // routed when the 402 Pro-gate fires
  onVideoGenerated?: () => void;   // refresh callback after success
  onAfterSuccess?: () => void;     // optional: e.g. close modal (modal passes onClose)
}
interface BringToLifeInput {
  resultId: string;
  imageUrl: string | null;
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
}
function useBringToLife(args: UseBringToLifeArgs): {
  bringToLife: (input: BringToLifeInput) => Promise<void>;
  isGeneratingVideo: boolean;
  progressLabel: string | null;
  progressPercentage: number;
};
```

Internals (moved, not rewritten): guard on `imageUrl`; `generateVideoForResult`; handle
`VIDEO_ALREADY_EXISTS`; `pollVideoGeneration`; on success call `onVideoGenerated` +
`onAfterSuccess`; on error detect Pro-gate via `/pro feature|video pack|upgrade/i` and route
to `onUpgrade`, else a generic failure alert. Progress state (`isGeneratingVideo`,
`progressLabel`, `progressPercentage`) lives in the hook and drives both surfaces' overlays.

**`src/components/ui/TryOnResultModal.tsx`:**
- Use `useBringToLife` for any residual needs, but the **generate button (▶) is removed from
  the rail**.
- **Video playback stays:** the existing already-has-video display/`Play` overlay
  (`canShowVideo`, `handleVideoPress` for playing an existing `result_video_url`) is kept.
  Only the *generation* action leaves. `onVideoGenerated` is no longer triggered from the
  modal (generation happens in the canvas), so its wiring in the modal is removed.

**`src/components/screens/VirtualChangingRoomScreen.tsx`:**
- Call `useBringToLife({ onUpgrade: openUpgradePaywall, onVideoGenerated: <refresh canvas result> })`.
- Add a new `controlSection` after the Pose selector (~line 3495), gated on `!!canvasTryOnResult`:
  a "Bring to life" button that calls
  `bringToLife({ resultId: canvasTryOnResult.id, imageUrl: canvasTryOnResult.result_image_url })`.
  (Canvas has no per-variation active item like the modal gallery; passing the current
  `result_image_url` is correct — it animates whatever is shown.)
- Render the hook's progress overlay while `isGeneratingVideo` (reuse the canvas's existing
  variation-loading overlay style for consistency).
- On success, refresh `canvasTryOnResult` so the generated video is reflected (re-fetch via
  `virtualTryOnService.getTryOnResult(id)` or reuse the existing refresh path).

### Result rail, before → after

```
Before:  [ save | share | delete | 💬 chat | ▶ video ]
After:   [ save | share | delete | ✏️ edit-in-canvas ]
```

Video generation lives in Avatar Settings (Scene → Color → Pose → **Bring to life**).
Video playback of an existing video stays in the modal.

## Error Handling

- **Edit-in-canvas:** if `editResult` lacks `result_image_url`, `handleTryOnResult` already
  logs and no-ops gracefully; the canvas just shows its normal empty/avatar state. The nonce
  guard prevents re-fire on refocus.
- **Video generation:** unchanged from today — `VIDEO_ALREADY_EXISTS` alert, 402 Pro-gate →
  upgrade, generic failure alert. Now centralized in the hook so both surfaces behave
  identically.

## Testing

- **`useBringToLife` unit test** (`src/components/tryOn/__tests__/useBringToLife.test.ts`):
  - success path calls `generateVideoForResult` then `pollVideoGeneration`, fires
    `onVideoGenerated` + `onAfterSuccess`.
  - `VIDEO_ALREADY_EXISTS` short-circuits with the right alert, no poll error.
  - 402 Pro-gate message routes to `onUpgrade`.
  - missing `imageUrl` aborts before any network call.
  Mock `virtualTryOnService` and `Alert` as existing tests do.
- **Edit-in-canvas** relies on the proven nonce+ref deep-link pattern; covered by manual
  device verification (Profile → open result → Edit → lands on Try On with the look loaded →
  apply a pose → composites on top).
- `npx tsc --noEmit` clean for all touched files; existing modal/canvas tests still pass.

## Risks / Honest Notes

- **Hook extraction fidelity is the main risk.** The modal's video flow is variation-aware
  (`activeItem`/`activeVariationId`). The hook accepts those as explicit `BringToLifeInput`
  fields so the modal could still pass them if it ever regenerates — but since the modal's
  generate button is removed, the modal no longer calls `bringToLife` for generation. The
  canvas passes only `resultId` + `imageUrl`, which is correct for "animate the current look."
- **Refreshing the canvas after video success** must not clobber in-progress edits. We
  re-fetch the result by id and set `canvasTryOnResult`; if the user has navigated away or
  changed the result, guard on the id matching before applying.
- Moderate size: **1 new file + 4 edited files**. Mostly mechanical once the hook boundary is
  fixed.

## Files Touched

| File | Part | Change |
|---|---|---|
| `src/types/navigation.ts` | A | add `editResult` + `editNonce` to TryOn params |
| `src/components/screens/ProfileScreen.tsx` | A | `handleChatWithItem` → `handleEditInCanvas`; pass `onReturnToCanvas`; drop `onNavigateToChat` |
| `src/components/screens/VirtualChangingRoomScreen.tsx` | A+B | consume `editResult` nonce; add Bring-to-life control section + hook usage |
| `src/components/ui/TryOnResultModal.tsx` | A+B | rewire rail button to `onReturnToCanvas` + edit icon; remove ▶ generate button; keep playback; drop `onNavigateToChat` |
| `src/components/tryOn/useBringToLife.ts` (new) | B | extracted shared video-generation hook |
| `src/components/tryOn/__tests__/useBringToLife.test.ts` (new) | B | hook unit tests |
