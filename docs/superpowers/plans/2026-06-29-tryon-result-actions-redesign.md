# Try-On Result Actions Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the try-on result modal's chat-about-item action with "edit in canvas", and move video generation from the modal into the canvas's Avatar Settings panel, sharing one video-generation hook.

**Architecture:** Part A reuses the already-declared-but-unwired `onReturnToCanvas` prop on `TryOnResultModal` and the existing `handleTryOnResult()` canvas loader; cross-tab triggering uses a `editResult`+`editNonce` route param consumed by a ref-guarded effect (same pattern as the `openSubscription` nonce already in the codebase). Part B extracts the modal's `handleBringToLife` flow into a `useBringToLife` hook; the modal keeps video *playback* but loses the generate button, and the canvas gains a "Bring to life" control gated on `canvasTryOnResult`.

**Tech Stack:** React Native 0.81 + Expo SDK 54, TypeScript, React Navigation (bottom tabs + stack), `virtualTryOnService` (Supabase Edge Functions), Jest.

## Global Constraints

- React Native APIs only — no `localStorage`, `window`, or `document`.
- Prefer existing services/components over new parallel abstractions.
- The AI stylist persona is "Gem" (not Emma) — irrelevant here since chat-about-item is being removed, but do not add new Emma/Gem copy.
- The in-app upgrade path is `openUpgradePaywall()` in `VirtualChangingRoomScreen` and `onUpgrade` (=`handleUpgradePress`) in `ProfileScreen` — route Pro-gates there, never to an external URL.
- `virtualTryOnService.generateVideoForResult(tryOnResultId: string, options: VideoGenerationOptions): Promise<{ success: boolean; message: string; error?: string }>`
- `virtualTryOnService.pollVideoGeneration(tryOnResultId: string, maxAttempts = 60): Promise<TryOnResult | null>`
- `VideoGenerationOptions = { variationId?, variationType?, variationValue?, variationLabel?, imageUrl?, originalImageUrl?, prompt?, sceneDescription?, targetGender? }`
- Pro-gate detection regex (copy verbatim): `/pro feature|video pack|upgrade/i`

---

## File Structure

| File | Responsibility |
|---|---|
| `src/components/tryOn/useBringToLife.ts` (new) | Owns the video generate→poll→paywall→done flow + progress state, consumed by both surfaces |
| `src/components/tryOn/__tests__/useBringToLife.test.ts` (new) | Unit tests for the hook |
| `src/types/navigation.ts` | Adds `editResult` + `editNonce` to the `TryOn` route params |
| `src/components/screens/ProfileScreen.tsx` | Renames chat handler to edit-in-canvas; wires `onReturnToCanvas`; drops `onNavigateToChat` |
| `src/components/screens/VirtualChangingRoomScreen.tsx` | Consumes `editResult` nonce; renders the Bring-to-life control using the hook |
| `src/components/ui/TryOnResultModal.tsx` | Rewires rail button to edit-in-canvas; removes the generate button; keeps playback; drops `onNavigateToChat` |

---

## Task 1: Extract video-generation logic + `useBringToLife` hook (Part B foundation)

Build the shared logic first so both surfaces can consume it. **This project has no React hook/component test renderer** (no `@testing-library/react-native`, no `react-test-renderer`) — existing tests cover *pure extracted functions* (see `src/components/screens/__tests__/searchScreenState.test.ts`). So we split a plain, fully-testable async function `runBringToLife(input, deps)` from a thin `useBringToLife` hook that only wires React state around it. We test the plain function.

**Files:**
- Create: `src/components/tryOn/useBringToLife.ts`
- Test: `src/components/tryOn/__tests__/useBringToLife.test.ts`

**Interfaces:**
- Consumes: `virtualTryOnService.generateVideoForResult`, `virtualTryOnService.pollVideoGeneration` (signatures in Global Constraints); `TryOnVariation` from `../../services/virtualTryOnService`.
- Produces:
  ```ts
  interface BringToLifeInput {
    resultId: string;
    imageUrl: string | null;
    variationId?: string | null;
    variationType?: TryOnVariation['variation_type'];
    variationValue?: string | null;
    variationLabel?: string | null;
  }
  interface BringToLifeDeps {
    onUpgrade?: () => void;
    onVideoGenerated?: () => void;
    onAfterSuccess?: () => void;
    setProgress?: (label: string | null, pct: number) => void;
  }
  // Pure, renderer-free — unit-tested directly:
  function runBringToLife(input: BringToLifeInput, deps?: BringToLifeDeps): Promise<void>;
  // Thin React wrapper around runBringToLife:
  function useBringToLife(args?: { onUpgrade?: () => void; onVideoGenerated?: () => void; onAfterSuccess?: () => void }): {
    bringToLife: (input: BringToLifeInput) => Promise<void>;
    isGeneratingVideo: boolean;
    progressLabel: string | null;
    progressPercentage: number;
  };
  ```

- [ ] **Step 1: Write the failing test**

Create `src/components/tryOn/__tests__/useBringToLife.test.ts` (tests the pure `runBringToLife`, no renderer):

```ts
import { Alert } from 'react-native';
import { runBringToLife } from '../useBringToLife';
import { virtualTryOnService } from '../../../services/virtualTryOnService';

jest.mock('../../../services/virtualTryOnService', () => ({
  virtualTryOnService: {
    generateVideoForResult: jest.fn(),
    pollVideoGeneration: jest.fn(),
  },
}));

const mockGenerate = virtualTryOnService.generateVideoForResult as jest.Mock;
const mockPoll = virtualTryOnService.pollVideoGeneration as jest.Mock;

describe('runBringToLife', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('aborts before any network call when imageUrl is missing', async () => {
    await runBringToLife({ resultId: 'r1', imageUrl: null });
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Image Unavailable', expect.any(String));
  });

  it('generates then polls and fires success callbacks', async () => {
    mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });
    const onVideoGenerated = jest.fn();
    const onAfterSuccess = jest.fn();

    await runBringToLife(
      { resultId: 'r1', imageUrl: 'https://i/img.png' },
      { onVideoGenerated, onAfterSuccess },
    );

    expect(mockGenerate).toHaveBeenCalledWith('r1', expect.objectContaining({ imageUrl: 'https://i/img.png' }));
    expect(mockPoll).toHaveBeenCalledWith('r1');
    expect(onVideoGenerated).toHaveBeenCalled();
    // onAfterSuccess fires via the success Alert's button onPress:
    const successCall = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Success!');
    (successCall![2] as Array<{ onPress?: () => void }>)[0].onPress?.();
    expect(onAfterSuccess).toHaveBeenCalled();
  });

  it('short-circuits on VIDEO_ALREADY_EXISTS without polling', async () => {
    mockGenerate.mockResolvedValue({ success: false, error: 'VIDEO_ALREADY_EXISTS', message: 'exists' });
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(mockPoll).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Video Already Exists', expect.any(String));
  });

  it('routes the Pro-gate (402) message to onUpgrade', async () => {
    mockGenerate.mockResolvedValue({ success: false, message: 'AI videos are a Pro feature. Upgrade to continue.' });
    const onUpgrade = jest.fn();
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' }, { onUpgrade });
    const lastCall = (Alert.alert as jest.Mock).mock.calls.at(-1);
    const buttons = lastCall![2] as Array<{ text: string; onPress?: () => void }>;
    buttons.find((b) => b.text === 'Upgrade')?.onPress?.();
    expect(onUpgrade).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/components/tryOn/__tests__/useBringToLife.test.ts`
Expected: FAIL with "Cannot find module '../useBringToLife'".

- [ ] **Step 3: Write the logic + hook**

Create `src/components/tryOn/useBringToLife.ts` (logic moved verbatim from `TryOnResultModal.handleBringToLife`):

```ts
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { TryOnVariation, virtualTryOnService } from '../../services/virtualTryOnService';

export interface BringToLifeInput {
  resultId: string;
  imageUrl: string | null;
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
}

export interface BringToLifeDeps {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
  setProgress?: (label: string | null, pct: number) => void;
}

/**
 * Pure, renderer-free video-generation flow. Unit-tested directly.
 * generate -> (already-exists / Pro-gate handling) -> poll -> success.
 */
export async function runBringToLife(input: BringToLifeInput, deps: BringToLifeDeps = {}): Promise<void> {
  const { onUpgrade, onVideoGenerated, onAfterSuccess, setProgress } = deps;
  if (!input.resultId) return;
  if (!input.imageUrl) {
    Alert.alert('Image Unavailable', 'Select a look to bring to life.');
    return;
  }

  setProgress?.('Starting video generation...', 10);

  try {
    const result = await virtualTryOnService.generateVideoForResult(input.resultId, {
      variationId: input.variationId ?? null,
      variationType: input.variationType,
      variationValue: input.variationValue ?? null,
      variationLabel: input.variationLabel ?? null,
      imageUrl: input.imageUrl,
    });

    if (!result.success) {
      if (result.error === 'VIDEO_ALREADY_EXISTS') {
        Alert.alert('Video Already Exists', 'This try-on result already has a video!');
        return;
      }
      throw new Error(result.message);
    }

    setProgress?.('Bringing your try-on to life...', 50);

    const completed = await virtualTryOnService.pollVideoGeneration(input.resultId);

    if (completed?.result_video_url) {
      setProgress?.('Video ready!', 100);
      onVideoGenerated?.();
      Alert.alert(
        'Success!',
        input.variationLabel
          ? `Your "${input.variationLabel}" look has been brought to life!`
          : 'Your try-on has been brought to life! You can now view the video.',
        [{ text: 'Great!', onPress: () => onAfterSuccess?.() }],
      );
    } else {
      throw new Error('Video generation timed out or failed');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const isProGated = /pro feature|video pack|upgrade/i.test(message);
    if (isProGated) {
      Alert.alert(
        'Bring looks to life with Pro',
        message || 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.',
        onUpgrade
          ? [
              { text: 'Not now', style: 'cancel' },
              { text: 'Upgrade', onPress: () => onUpgrade() },
            ]
          : [{ text: 'OK' }],
      );
    } else {
      Alert.alert(
        'Video Generation Failed',
        "Sorry, we couldn't create a video for your try-on result. Please try again later.",
        [{ text: 'OK' }],
      );
    }
  }
}

export interface UseBringToLifeArgs {
  onUpgrade?: () => void;
  onVideoGenerated?: () => void;
  onAfterSuccess?: () => void;
}

/** Thin React wrapper: owns progress/loading state, delegates to runBringToLife. */
export function useBringToLife(args: UseBringToLifeArgs = {}) {
  const { onUpgrade, onVideoGenerated, onAfterSuccess } = args;
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [progressPercentage, setProgressPercentage] = useState(0);

  const bringToLife = useCallback(
    async (input: BringToLifeInput) => {
      setIsGeneratingVideo(true);
      try {
        await runBringToLife(input, {
          onUpgrade,
          onVideoGenerated,
          onAfterSuccess,
          setProgress: (label, pct) => {
            setProgressLabel(label);
            setProgressPercentage(pct);
          },
        });
      } finally {
        setIsGeneratingVideo(false);
      }
    },
    [onUpgrade, onVideoGenerated, onAfterSuccess],
  );

  return { bringToLife, isGeneratingVideo, progressLabel, progressPercentage };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest src/components/tryOn/__tests__/useBringToLife.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep useBringToLife || echo OK`
Expected: `OK`

- [ ] **Step 6: Commit**

```bash
git add src/components/tryOn/useBringToLife.ts src/components/tryOn/__tests__/useBringToLife.test.ts
git commit -m "feat(tryon): extract runBringToLife logic + useBringToLife hook"
```

---

## Task 2: Add `editResult`/`editNonce` to TryOn route params (Part A foundation)

**Files:**
- Modify: `src/types/navigation.ts` (the `TryOn` member of `RootTabParamList`)

**Interfaces:**
- Consumes: existing `TryOnResult` type (already imported at top of `navigation.ts`).
- Produces: `TryOn` route accepts `editResult?: TryOnResult` and `editNonce?: number`.

- [ ] **Step 1: Edit the type**

In `src/types/navigation.ts`, find the `TryOn` member:

```ts
  TryOn: {
    product?: TryOnProductDeepLink;
    garment?: TryOnGarmentDeepLink;
    preparation?: GarmentPreparationRequest;
  } | undefined;
```

Replace with:

```ts
  TryOn: {
    product?: TryOnProductDeepLink;
    garment?: TryOnGarmentDeepLink;
    preparation?: GarmentPreparationRequest;
    // Load a saved result back onto the canvas to keep editing it (composite).
    // editNonce is a one-shot trigger so repeated "Edit in canvas" taps re-fire.
    editResult?: TryOnResult;
    editNonce?: number;
  } | undefined;
```

Verify `TryOnResult` is imported at the top of the file (`grep -n "TryOnResult" src/types/navigation.ts`). It is imported on line 1 (`import { TryOnResult } from '../services/virtualTryOnService';`). If absent, add that import.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep navigation.ts || echo OK`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add src/types/navigation.ts
git commit -m "feat(nav): TryOn route accepts editResult for edit-in-canvas"
```

---

## Task 3: Consume `editResult` in the canvas + render Bring-to-life control (Part A + Part B canvas side)

**Files:**
- Modify: `src/components/screens/VirtualChangingRoomScreen.tsx`

**Interfaces:**
- Consumes: `useBringToLife` (Task 1); `editResult`/`editNonce` params (Task 2); existing `handleTryOnResult`, `canvasTryOnResult`, `openUpgradePaywall`, `tryOnRoute`, `virtualTryOnService.getTryOnResult`.
- Produces: canvas loads a passed result for editing; a "Bring to life" button appears in Avatar Settings.

- [ ] **Step 1: Import the hook**

Near the other local imports (e.g. after the `PoseSelector` import around line 93), add:

```ts
import { useBringToLife } from '../tryOn/useBringToLife';
```

- [ ] **Step 2: Add the edit-result deep-link effect**

Find the existing TryOn deep-link effect (the one reading `tryOnRoute.params`, near line 698). Directly after it, add a ref + effect:

```ts
  const consumedEditNonceRef = useRef<number | null>(null);
  useEffect(() => {
    const params = tryOnRoute.params;
    const nonce = params?.editNonce;
    if (typeof nonce !== 'number' || !params?.editResult) return;
    if (consumedEditNonceRef.current === nonce) return;
    consumedEditNonceRef.current = nonce;
    // Existing loader: sets canvasTryOnResult + tryOnResults, marks step complete.
    handleTryOnResult(params.editResult);
  }, [tryOnRoute.params?.editNonce]);
```

(`useRef` is already imported in this file; confirm with `grep -n "useRef" src/components/screens/VirtualChangingRoomScreen.tsx | head -1`.)

- [ ] **Step 3: Wire the hook with a canvas-result refresh**

After `canvasTryOnResult` state is declared (line ~387) and after `openUpgradePaywall` is defined (it is a function declaration, hoisted), add near the other handlers (e.g. just below `openPricingPage`/`ensureVariationAccess`, around line 1962):

```ts
  const refreshCanvasResultVideo = useCallback(async () => {
    const id = canvasTryOnResult?.id;
    if (!id) return;
    try {
      const refreshed = await virtualTryOnService.getTryOnResult(id);
      // Guard: only apply if the canvas still shows the same result.
      if (refreshed && canvasTryOnResult?.id === refreshed.id) {
        setCanvasTryOnResult(refreshed);
      }
    } catch (err) {
      console.warn('Bring-to-life refresh failed', err);
    }
  }, [canvasTryOnResult?.id]);

  const { bringToLife, isGeneratingVideo: isCanvasVideoLoading } = useBringToLife({
    onUpgrade: openUpgradePaywall,
    onVideoGenerated: refreshCanvasResultVideo,
  });
```

(`useCallback` is already imported; confirm with `grep -n "useCallback" src/components/screens/VirtualChangingRoomScreen.tsx | head -1`.)

- [ ] **Step 4: Render the Bring-to-life control in Avatar Settings**

Find the Pose `controlSection` (around line 3486-3495). Immediately after its closing `</View>`, add a new section:

```tsx
              {/* Bring to life (video) - sits with the other variation controls */}
              {!!canvasTryOnResult?.result_image_url && (
                <View style={styles.controlSection}>
                  <TouchableOpacity
                    style={styles.bringToLifeButton}
                    activeOpacity={0.85}
                    disabled={isCanvasVideoLoading}
                    onPress={() =>
                      bringToLife({
                        resultId: canvasTryOnResult.id,
                        imageUrl: canvasTryOnResult.result_image_url ?? null,
                      })
                    }
                  >
                    {isCanvasVideoLoading ? (
                      <AppSpinner size={18} color="#fff" />
                    ) : (
                      <Play size={18} color="#fff" fill="#fff" />
                    )}
                    <Text style={styles.bringToLifeButtonText}>
                      {isCanvasVideoLoading ? 'Bringing to life...' : 'Bring to life'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
```

**`Play` is NOT currently imported in this file** — add it to the existing `lucide-react-native` import block (the block ending at line ~47, which includes `User`, `Shirt`, `Settings`, `Palette`, etc.) by adding `Play,`. The spinner uses **`AppSpinner`** (already imported from `../ui/FashionLoader`, line 73) to match the canvas's existing loading UI — do NOT introduce `ActivityIndicator`. `TouchableOpacity`, `Text`, `View` are already imported from `react-native`.

- [ ] **Step 5: Add styles**

In this file's `StyleSheet.create({...})`, add:

```ts
  bringToLifeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bringToLifeButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
```

(`colors` is already imported in this file.)

- [ ] **Step 6: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep VirtualChangingRoomScreen || echo OK`
Expected: `OK`

- [ ] **Step 7: Commit**

```bash
git add src/components/screens/VirtualChangingRoomScreen.tsx
git commit -m "feat(tryon): load result for editing + Bring-to-life in Avatar Settings"
```

---

## Task 4: Rewire ProfileScreen chat handler → edit-in-canvas

**Files:**
- Modify: `src/components/screens/ProfileScreen.tsx`

**Interfaces:**
- Consumes: `editResult`/`editNonce` params (Task 2); existing `navigation`.
- Produces: `handleEditInCanvas` passed to the modal as `onReturnToCanvas`; `onNavigateToChat` no longer passed.

- [ ] **Step 1: Replace the handler**

Find `handleChatWithItem` (around line 1519). Replace the whole `useCallback` with:

```ts
  const handleEditInCanvas = useCallback((result: TryOnResult) => {
    // Close the result modal, then load the result onto the Try On canvas to
    // keep editing it (composite mode). editNonce makes repeated taps re-fire.
    setShowTryOnModal(false);
    setSelectedTryOnResult(null);
    navigation.navigate('Main', {
      screen: 'TryOn',
      params: { editResult: result, editNonce: Date.now() },
    });
  }, [navigation]);
```

- [ ] **Step 2: Update the modal props**

Find the `<TryOnResultModal ... />` (around line 1759). Replace the line:

```tsx
        onNavigateToChat={handleChatWithItem}
```

with:

```tsx
        onReturnToCanvas={handleEditInCanvas}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep ProfileScreen || echo OK`
Expected: `OK` (any error here likely means a stale reference to `handleChatWithItem` remains — `grep -n "handleChatWithItem\|onNavigateToChat" src/components/screens/ProfileScreen.tsx` should return nothing.)

- [ ] **Step 4: Commit**

```bash
git add src/components/screens/ProfileScreen.tsx
git commit -m "feat(profile): result modal opens edit-in-canvas instead of chat"
```

---

## Task 5: Rewire the modal rail button + remove the generate button

**Files:**
- Modify: `src/components/ui/TryOnResultModal.tsx`

**Interfaces:**
- Consumes: existing `onReturnToCanvas` prop (already declared, line ~55).
- Produces: rail button calls `onReturnToCanvas`; the `▶` generate button is removed; video playback remains.

- [ ] **Step 1: Swap the chat icon import for an edit icon**

In the lucide import block (lines 16-24), remove `MessageCircle` and add `Wand2`:

```ts
import {
  X,
  Share2,
  Play,
  Save,
  Image as ImageIcon,
  Wand2,
  Trash2
} from 'lucide-react-native';
```

- [ ] **Step 2: Rewire the rail button (chat → edit-in-canvas)**

Find the "Chat Icon" `TouchableOpacity` (around line 677-689). Replace the whole block with:

```tsx
            {/* Edit in canvas */}
            <TouchableOpacity
              onPress={() => {
                if (tryOnResult && onReturnToCanvas) {
                  onReturnToCanvas(tryOnResult);
                  onClose('dismiss');
                }
              }}
              style={styles.sidebarButton}
              disabled={!onReturnToCanvas}
            >
              <Wand2 size={24} color="white" />
            </TouchableOpacity>
```

- [ ] **Step 3: Remove the rail generate (Bring to Life) button**

Directly below, delete the entire `{shouldShowBringToLifeButton && ( ... )}` block (around line 691-700) that renders the `Play` rail button. Video generation now lives in the canvas.

- [ ] **Step 4: Make the playback overlay playback-only**

Find `handleVideoPress` (around line 429-440). It currently falls through to `handleBringToLife()` when there is no video. Replace its body with playback-only:

```ts
  const handleVideoPress = () => {
    if (!tryOnResult?.id) return;
    if (activeItemIsVideoSource && tryOnResult.result_video_url) {
      setShowVideo((prev) => !prev);
    }
  };
```

- [ ] **Step 5: Remove now-dead generation code from the modal**

Delete `handleBringToLife` (around line 331-426) — its logic now lives in `useBringToLife` and the modal no longer generates. Then remove the now-unused pieces it referenced **only if unused elsewhere** (check each with grep before deleting):
- `shouldShowBringToLifeButton` (line ~198) — `grep -n "shouldShowBringToLifeButton" src/components/ui/TryOnResultModal.tsx`; remove its declaration if the only remaining hit is the declaration.
- The generation loading overlay JSX `{isGeneratingVideo && ( ... )}` (around line 705) and the state `isGeneratingVideo`, `videoGenerationProgress`, `progressPercentage`, `setIsGeneratingVideo`, etc. — remove only if grep shows no remaining references after the above deletions.

Keep everything related to **playback**: `showVideo`, `canShowVideo`, the `AVVideo` overlay (line ~563), the center play overlay (line ~526), `activeItemIsVideoSource`.

- [ ] **Step 6: Remove the `onNavigateToChat` prop**

In the interface (line ~57) delete `onNavigateToChat?: (result: TryOnResult) => void;` and remove `onNavigateToChat` from the destructured props (line ~71). Confirm no references remain: `grep -n "onNavigateToChat\|MessageCircle\|handleBringToLife" src/components/ui/TryOnResultModal.tsx` should return nothing.

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep TryOnResultModal || echo OK`
Expected: `OK`. Fix any "declared but never read" errors by removing the dead symbol (TS surfaces leftover video-generation state here).

- [ ] **Step 8: Run the full test + typecheck sweep**

Run:
```bash
npx jest src/components/tryOn/__tests__/useBringToLife.test.ts
npx tsc --noEmit 2>&1 | grep -E "TryOnResultModal|VirtualChangingRoomScreen|ProfileScreen|navigation.ts|useBringToLife" || echo "ALL CLEAN"
```
Expected: hook tests PASS; typecheck prints `ALL CLEAN`.

- [ ] **Step 9: Commit**

```bash
git add src/components/ui/TryOnResultModal.tsx
git commit -m "feat(tryon): result modal rail uses edit-in-canvas; remove generate button (playback kept)"
```

---

## Manual Verification (after all tasks)

On a physical device or simulator (video/IAP need a real build, not Expo Go):

1. **Edit-in-canvas:** Profile → tap a saved try-on → tap the ✏️ (wand) rail button → app switches to the Try On tab with that look loaded on the canvas → change a pose → the new pose composites on top of the look (not the bare avatar).
2. **Video in settings:** On the Try On tab with a result loaded, scroll Avatar Settings past Scene/Color/Pose → tap "Bring to life" → progress shows → on success the result refreshes with a video. For a non-Pro user out of credits, the Pro-gate alert routes to the in-app paywall (not an external page).
3. **Modal playback:** Open a saved result that already has a video → the center play overlay still plays it. The rail no longer has a chat or generate button — only save, share, delete, and edit.

---

## Self-Review Notes

- **Spec coverage:** Part A (edit-in-canvas) = Tasks 2,3,4,5. Part B (video-to-settings + hook) = Tasks 1,3,5. Modal playback retained = Task 5 step 4-5. Pro-gate routing = Task 1 + Task 3 (`onUpgrade: openUpgradePaywall`). All spec sections map to a task.
- **Type consistency:** `useBringToLife` / `BringToLifeInput` / `bringToLife` names identical across Tasks 1, 3, 5. `onReturnToCanvas` used in Tasks 4 and 5 matches the existing prop. `editResult`/`editNonce` consistent across Tasks 2, 3, 4.
- **No placeholders:** every code step shows full code; grep-guards added where deletions depend on no remaining references.
