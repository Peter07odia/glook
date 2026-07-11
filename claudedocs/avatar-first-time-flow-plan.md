# First-Time Avatar Creation: Investigation & Fix Plan

**Date:** 2026-07-11
**Branch:** `feat/avatar-first-time-flow`, based on `feat/android-daily-fit-widget` (NOT `main` — main is ~2,000 lines behind on VirtualChangingRoomScreen; the code under repair only exists on the widget branch line)
**Status:** IMPLEMENTED 2026-07-11 (Tasks 1–4). Decisions locked:
- Entry flow: **welcome step first** (`AvatarWelcomePrompt` → 4-example photo grid)
- Cropping: **custom 3:4 crop screen** (`PhotoCropScreen` + `photoCropGeometry.ts`)
- Task 4 resolved by unification itself: first-run path now uses `handlePhotosUploaded`, which opens the avatar drawer with the Lottie processing tile
- Remaining: on-device iOS verification of the full first-run journey (fresh install / cleared `hasSeenTryOnAvatarPrompt`)

## Problem statements (from user report)

1. First-time users on the Try On tab get a bare "Create Your Avatar" modal (Take Photo / Choose from Gallery) instead of the four-example guided flow that Settings → Change Avatar shows.
2. The screen freezes completely on that modal — no touches register, app must be killed.
3. No cropping when uploading avatar photos.
4. No loading state on the main try-on screen during first-time avatar creation (the Settings path has one and "works okay").

## Investigation findings

### Two parallel avatar-creation UIs exist

| | First-time flow (broken) | Settings "Change Avatar" flow (works) |
|---|---|---|
| Component | Inline `AvatarCreationFlow` defined **inside** `VirtualChangingRoomScreen` (line 2742) | `PhotoUploadScreen.tsx` (top-level component, `src/components/tryOn/`) |
| UI | Bare modal: Take Photo / Choose from Gallery / Later | 2x2 grid with 4 example photos (Front required, Face, Side, Back) |
| Photos sent | Front only (`processAvatarCreation`, line 2799) | Up to 4 views (`handlePhotosUploaded`, line 2971) → better avatar quality |
| Loading state | Inside the same fragile modal | Right avatar drawer opens with Lottie processing tile (line 3510) — the flow the user says works |
| Old-avatar cleanup | None (accumulates) | Deletes previous personal avatars (line 3023) |
| Trigger | Effect at line 1332: authenticated + avatars loaded + zero avatars + `hasSeenTryOnAvatarPrompt` not set | `setShowPhotoUpload(true)` from Create tile (3499) / Change button (3857) |

### Freeze root cause (Phase 1 complete)

`AvatarCreationFlow` is declared inside the parent component's body and rendered as `<AvatarCreationFlow />` (line 3073). Every parent re-render creates a **new component type**, so React fully unmounts and remounts the subtree — including the **native `Modal`**.

`VirtualChangingRoomScreen` (5,840 lines) re-renders constantly while the modal is open:
- `requestMediaPermission()` (MediaLibrary permission hook, line 850) updates state **right before** `launchImageLibraryAsync` presents the native picker;
- the processing-message interval (line 865) re-renders every few seconds during the 35–70s generation;
- image-loading state maps, timers, etc.

On iOS, tearing down and re-presenting a native modal while a picker/alert is being presented from it orphans the presentation — an invisible full-screen window keeps eating touches → total freeze until app restart. The warn-only `Alert.alert('Photo tip')` (line 2817) firing mid-remount is a second trigger of the same class. The blank "Later" pill in the screenshot is consistent with mid-remount rendering.

Evidence that this is the differentiator: `PhotoUploadScreen` launches the same pickers with the same APIs but is a stable top-level component — and that flow doesn't freeze.

### Cropping status

- All avatar photo pickers use `allowsEditing: false` (PhotoUploadScreen lines 70/83, inline flow lines 2756/2784).
- `SettingsModal` (profile photo) already uses `allowsEditing: true` — native crop precedent exists.
- `expo-image-manipulator ~14.0.8` is already installed.
- **iOS caveat:** the native `allowsEditing` editor forces a **square** crop and ignores `aspect`. Square-cropping a full-body front view cuts head/legs and would *hurt* avatar generation quality. Android respects `aspect: [3, 4]`.

## Fix plan

### Task 1 — Unify: first-time flow opens `PhotoUploadScreen` (fixes #1, #2, #4 together)

1. In the first-time trigger effect (line 1332), replace `setShowAvatarPrompt(true)` with the new welcome step (**decided**).
   - New top-level component `src/components/tryOn/AvatarWelcomePrompt.tsx`: title, one line of copy, "Get Started" + "Later". No pickers, no async work inside it, so nothing can freeze. "Get Started" → closes prompt → `setShowPhotoUpload(true)`.
   - Mark `hasSeenTryOnAvatarPrompt` when the user proceeds *or* dismisses (fire-and-forget; never `await` before closing UI).
2. First-time creation then flows through the existing `handlePhotosUploaded` — same 4-photo payload, same old-avatar cleanup, same right-drawer Lottie loading state the user already trusts.
3. Delete dead code: `AvatarCreationFlow`, `processAvatarCreation`, `handleCameraCapture`/`handlePhotoLibrary` (inline versions), `showAvatarPrompt`/`avatarCreationStep` 'prompt'/'complete' branches where now unused, and the ~20 orphaned `avatarPrompt*` styles.
   - Note: `processAvatarCreation` had a warn-only quality gate (`analyzeAvatarSource`); `handlePhotosUploaded` does not. Deleting it keeps parity with the flow that works; porting the gate into `handlePhotosUploaded` is an optional follow-up (must fire *after* all modals settle to avoid the Alert-over-dying-modal class of bug).
4. Keep the "Avatar Created!" completion moment? `handlePhotosUploaded` currently just closes the drawer after 2s. Optional small win: brief success toast/banner instead of the old modal's celebration step.

### Task 2 — Cropping in `PhotoUploadScreen` (fixes #3)

**Decided: custom crop step** (native `allowsEditing` rejected — iOS forces square, which cuts head/legs on full-body shots).

- New component `src/components/tryOn/PhotoCropScreen.tsx` (or shared `src/components/shared/` if wardrobe wants it later): full-screen modal showing the picked image with a fixed 3:4 crop window, pan + pinch to position, "Cancel" / "Use Photo".
- On confirm: `ImageManipulator.manipulateAsync(uri, [{ crop: {...} }], { compress: 0.9, format: JPEG })` → cropped URI flows into the existing `PhotoSlot.image`.
- Applies to all four tiles (Front/Face/Side/Back) in `PhotoUploadScreen`; keep `allowsEditing: false` in the pickers.
- Gesture handling: use `react-native-gesture-handler` (already a dependency via RN/Expo) — verify before building; fall back to PanResponder if not.

### Task 3 — Loading-state check on the main canvas

After unification the first-time path inherits the drawer processing tile. Verify the main canvas also communicates progress (the drawer partially covers it). If not obvious enough on device, add a lightweight overlay/banner on the canvas bound to `isProcessingAvatar` — copy the existing pattern, no new state.

### Task 4 — Tests & verification

- Extend/add tests: first-time trigger opens the new flow (AsyncStorage seen-key logic), `PhotoUploadScreen` passes crop params, `handlePhotosUploaded` unchanged behavior. Follow existing patterns in `src/components/tryOn/__tests__/`.
- `npx tsc --noEmit`, targeted `npm test`.
- **On-device iOS verification** (freeze was device-visible): fresh install / cleared `hasSeenTryOnAvatarPrompt`, walk the full first-time flow: prompt → 4-photo grid → pick with crop → loading → avatar appears on canvas. Confirm no freeze through permission prompts + picker + generation.

## Out of scope

- Avatar generation quality / model changes (see `avatar_creation_overhaul` memory — separate locked plan).
- The `anonymous-user-` fallback userId in creation paths (pre-existing; worth a follow-up).
