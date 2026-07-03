# OpenAI Avatar Generation Design

## Scope

Use OpenAI `gpt-image-2` only for the `create_avatar` image-generation step. Keep Gemini source-photo analysis, identity scoring, virtual try-on, wardrobe processing, and every other provider path unchanged.

## Request

- Endpoint: OpenAI Images API `POST /v1/images/edits`
- Model: `gpt-image-2`
- Size: `1024x1536`
- Quality: `medium`
- Output: PNG with automatic background handling
- Inputs: primary source photo followed by any successfully loaded face, side, and back references
- Prompt: reuse the active gender-aware avatar prompt and framing requirements

## Data Flow

The client continues calling the existing `gemini-virtual-tryon` Edge Function with `operation: create_avatar`. The function runs its existing Gemini photo analysis, sends the source images and final prompt to OpenAI once, uploads the returned PNG to the existing `avatars` bucket, and writes the existing `user_avatars` row. The OpenAI result is not sent through the former post-generation identity-scoring retry, keeping cost to one OpenAI request per avatar.

There is no silent Gemini generation fallback. Missing configuration or OpenAI errors return a clear avatar-creation error so tests prove which provider generated the image.

## Configuration

The Edge Function reads `OPENAI_API_KEY` and optional `OPENAI_AVATAR_MODEL`, `OPENAI_AVATAR_SIZE`, and `OPENAI_AVATAR_QUALITY` secrets. Defaults are `gpt-image-2`, `1024x1536`, and `medium`.

## Verification

Unit tests cover request construction, data-URL conversion, successful response parsing, malformed/error responses, and the single-call integration boundary. The focused Edge Function tests and TypeScript checks run before deployment. After deployment, one authenticated avatar creation verifies storage, metadata, and app display.
