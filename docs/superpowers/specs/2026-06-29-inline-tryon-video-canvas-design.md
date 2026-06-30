# Inline Try-On Video Canvas Design

## Goal

Make Bring to Life behave like pose and scene changes: return focus to the try-on canvas, show generation progress there, and play the completed video directly on the canvas.

## Interaction

- Pressing **Bring to life** collapses the settings sidebars before generation starts.
- The existing canvas loading treatment displays `Bringing your look to life...` for the full active start-and-poll cycle.
- When generation completes, the refreshed result replaces the canvas image with its matching video.
- The video autoplays, loops, starts muted, and fills the rounded canvas with cover sizing. A modest content zoom crops provider-encoded letterbox bands; edge cropping is preferred over visible borders.
- Playback controls are rendered as an unscaled overlay inside the rounded frame so cropping never hides them: progress/timestamp, rewind 10 seconds, play/pause, forward 10 seconds, mute/unmute, and fullscreen.
- Tapping the video surface hides the control overlay; tapping again restores it.
- Video playback is allowed only when the stored video belongs to the active base or variation image. Changing to another variation returns the canvas to its image.
- A failed generation keeps the source image visible and clears loading. A job that remains processing after the active polling window keeps existing resume/check-back behavior.

## Architecture

- `useBringToLife` remains responsible for generation/polling state and exposes progress to the screen.
- `VirtualChangingRoomScreen` owns sidebar collapse, canvas loading presentation, refreshed result state, and inline media selection.
- A small pure helper decides whether the current canvas source may display the stored video, using `video_variation_id`, active variation identity, and the base-image fallback.
- The existing `expo-av` `Video` dependency renders inline playback; no new media dependency or separate screen is introduced.

## Error Handling

- Start, provider, and terminal polling failures retain the current alerts and never replace the image with a broken player.
- Cancellation or switching results stops stale UI updates through the existing abortable resume flow.
- If video loading fails, the image remains the safe canvas fallback.

## Verification

- Test that Bring to Life collapses controls and activates canvas loading.
- Test loading remains visible while generation/polling is active and clears at terminal completion/failure.
- Test a matching completed video selects inline playback with autoplay, loop, muted, cropped cover sizing, and complete unscaled controls.
- Test a video for another variation does not replace the active image.
- Re-run the existing Bring to Life, polling, request, and Edge video suites.

## Non-Goals

- No separate video gallery, editor, download workflow, or replacement-video history.
- No changes to Veo generation settings, credits, prompts, or backend persistence.
