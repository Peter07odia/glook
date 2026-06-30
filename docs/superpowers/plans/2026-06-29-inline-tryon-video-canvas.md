# Inline Try-On Video Canvas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Collapse the settings UI into the try-on canvas during Bring to Life generation and autoplay the matching completed video inline.

**Architecture:** Keep generation and polling in `useBringToLife`. Add a pure canvas-video eligibility helper, preserve the locally selected image when refreshing the completed result, and let `VirtualChangingRoomScreen` render either the image or an `expo-av` video with the existing canvas loading overlay.

**Tech Stack:** React Native, Expo, `expo-av`, TypeScript, Jest, react-test-renderer.

---

## File Map

| File | Responsibility |
|---|---|
| `src/components/tryOn/canvasVideoPresentation.ts` | Pure matching rules for displaying a result video on the active canvas source |
| `src/components/tryOn/__tests__/canvasVideoPresentation.test.ts` | Base, variation, mismatch, and legacy matching tests |
| `src/components/tryOn/InlineCanvasVideo.tsx` | Cropped video surface and unscaled playback controls |
| `src/components/tryOn/__tests__/InlineCanvasVideo.test.tsx` | Control visibility and playback math tests |
| `src/components/tryOn/useBringToLife.ts` | Optional inline-success mode that avoids blocking autoplay with a success alert |
| `src/components/tryOn/__tests__/useBringToLife.test.ts` | Inline-success callback and alert behavior |
| `src/components/screens/VirtualChangingRoomScreen.tsx` | Collapse controls, canvas loading, selected-image-preserving refresh, and inline `Video` rendering |

### Task 1: Define Canvas Video Eligibility

- [ ] Write failing tests for: matching `video_variation_image_url`, matching `video_variation_id`, mismatched variation, missing video, and legacy video metadata.
- [ ] Run `npm test -- --runInBand src/components/tryOn/__tests__/canvasVideoPresentation.test.ts` and confirm module-not-found failure.
- [ ] Implement `canPlayVideoOnCanvas(result)` so a video is eligible only for the active source; permit legacy rows only when no variation-specific metadata exists.
- [ ] Re-run the focused test and commit the helper/tests.

### Task 2: Add Inline Success Behavior

- [ ] Add a failing hook test where `showSuccessAlert: false` completes, invokes `onVideoGenerated`, and does not show the success alert.
- [ ] Add `showSuccessAlert?: boolean` to `UseBringToLifeArgs`/dependencies, defaulting to `true` for existing consumers.
- [ ] Preserve failure, Pro, processing, cancellation, and callback behavior.
- [ ] Run `npm test -- --runInBand src/components/tryOn/__tests__/useBringToLife.test.ts`.

### Task 3: Wire Canvas Loading and Playback

- [ ] Replace the Bring to Life inline callback with `handleCanvasBringToLife`: collapse both sidebars, preserve the active source, and call `bringToLife`.
- [ ] Extend the existing canvas loading overlay condition with `isCanvasVideoLoading`; show the hook progress label or `Bringing your look to life...`.
- [ ] During completion refresh, merge the refreshed server result while preserving the current local `result_image_url`, so variation identity remains active on canvas.
- [ ] Render `InlineCanvasVideo` instead of `Image` when `canPlayVideoOnCanvas` is true. Keep the video cropped and expose unscaled progress, rewind, play/pause, forward, mute, and fullscreen controls. On playback error, fall back to the image.
- [ ] Hide inline video when pose, scene, color, or result selection changes to a nonmatching source.
- [ ] Run the canvas helper, Bring to Life, polling, request, and Edge focused suites with `--detectOpenHandles`; run TypeScript and record only the known unrelated baseline; run `git diff --check`.
- [ ] Stage only task hunks in the dirty screen file and commit `feat(video): play completed video on try-on canvas`.
