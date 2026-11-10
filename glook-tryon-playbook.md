# Glook Try-On Playbook — the complete strategy, granular and copy-paste ready

Built and proven Oct 17–20, 2026. This is the exact pipeline behind the fashion
channel's try-ons and videos — every prompt word-for-word, in the order they run.

## 0. The pipeline at a glance

```
Product screenshots → crop products → build master portraits (once)
  → extend master into full-body try-on stills (one per look)
  → for reels: re-derive every look as an edit of ONE locked frame
  → animate each still into a 10s clip (Omni Flash)
  → deliver full-length raw clips → user trims/cuts in CapCut
```

**Tools:** Nano Banana 2.1 (stills), Google Omni Flash via Interactions API (video),
ffmpeg (checks only — no grade on finals), CapCut (user's edit).

---

## 1. The model — identity setup (do this once)

The model is one consistent AI woman. Identity is carried by reference images,
never by text description alone — text-only generations drift to the default
"AI look".

**Reference images (in the workspace):**

| File | What it is |
|---|---|
| `fashion-channel/assets/face_sheet_curvy_v3.png` | The base identity — curvy v3 model, locked Oct 17. Long dark brown loose waves to mid-back, curvy figure with wide hips. |
| `fashion-channel/assets/master_batch/master_1.png` | Master portrait 1 — soft smile, front |
| `fashion-channel/assets/master_batch/master_2.png` | Master portrait 2 — **three-quarter angle, chin up (PREFERRED angle)** |
| `fashion-channel/assets/master_batch/master_3.png` | Master portrait 3 — warm laugh |
| `fashion-channel/assets/master_batch/master_4.png` | Master portrait 4 — over the shoulder (heavier makeup — use with care) |
| `fashion-channel/assets/master_batch/master_5.png` | Master portrait 5 — direct gaze |
| `fashion-channel/assets/master_batch/master_6.png` | Master portrait 6 — hand in hair |

**Master portrait prompt (exact — this built all six masters):**

```
iPhone photo, chest-up close portrait, camera close, [POSE/EXPRESSION].
The woman is the SAME person from Image 1 — same face, same identity,
same long dark brown loose waves to mid-back.
Background: dark stained plywood wall with rich wood grain.
Bright soft beauty light on her face.
Her skin finish matches a beauty creator's: SMOOTH, EVEN, BRIGHT skin
with a dewy specular glow on the cheekbones, nose bridge and forehead —
luminous and clean like skincare-ad skin, glossy nude lips, soft glam makeup.
No grain, no noise, no mottled texture. No text.
```

- Image 1 = `face_sheet_curvy_v3.png` (the ONLY reference).
- Settings: `--size 4K --aspect 2:3` (output is 3392×5056).
- Generate 6–8, keep the best. Vary pose/expression only.

**Why masters exist:** full-body generations render the face at small scale and
"beautify" it into a waxy default. A close portrait keeps the face large, so the
finish stays photographic. Every later step inherits the face from a master.

---

## 2. Image generation settings (every still)

| Setting | Value | Why |
|---|---|---|
| Generator | Nano Banana 2.1 | — |
| Size | `--size 4K` (3392×5056) | Highest output; face keeps detail |
| Aspect | `--aspect 2:3` | 9:16-ish vertical for reels |
| Post-processing | **NONE** | Grain/sharpen/grade added the mottled "AI texture" — see §7 |

---

## 3. Product prep — screenshots to crops

Input: phone screenshots of product pages (flat lay / on-model / detail views).

**Crop recipe (removes phone UI, keeps the product):**

```python
from PIL import Image
im = Image.open(screenshot)
w, h = im.size
im.crop((int(w*0.06), int(h*0.12), int(w*0.94), int(h*0.70))).save(crop, quality=90)
```

Keep crops in the working folder (never `/tmp` — it wipes). Name them by product:
`coat_aicha.jpg`, `boot_seal1.jpg`, `bag_poppyhoney1.jpg`, etc. Two views per
product when available (front + detail/on-foot).

**Wearability check before generating (mandatory):** shoes must be visible with the
chosen bottom, lengths must be compatible, every piece verified against its
ACTUAL product photo, never its listing title. One statement piece minimum per
outfit; texture contrast required; no all-basics.

---

## 4. Try-on stills — the extension method (core technique)

**Never generate a full body from scratch.** Start from an approved master
portrait and extend it downward. The face is inherited, not redrawn.

**Extension prompt (exact):**

```
Extend Image 1 downward into a full-body photo.
Her head, face, hair and skin stay EXACTLY as in Image 1 — identical face,
identical expression, SOFT MATTE-NATURAL skin with visible fine pores,
faint sheen only, NO gloss, NO beauty filter.
PROPORTIONS: natural adult proportions — head SMALL relative to body,
about 1/7.5 of total height, LONG torso and LONG legs; do NOT keep the
large portrait-scale head.
Bright, even, high-key daylight like Image 1, NOT dark or moody.
TIGHT full-body framing, head near the top edge, feet near the bottom edge,
same plywood room, worn brown leather chair at the left edge, rug below.
No text.
```

**References, in order:** Image 1 = master portrait; Image 2+ = garment product
crops. Append the outfit after "Only continue the photo below the chest:", e.g.:

```
Only continue the photo below the chest: she wears the black base
(black turtleneck bodysuit, black mini skirt, sheer black tights)
PLUS Image 2's long cashew-beige trench coat with scarf collar and tie belt
worn open, PLUS Image 3's off-white over-the-knee stiletto boots,
holding Image 4's honey-tan top-handle bag with gold ring hardware
in one hand, clearly visible.
```

**The set (always the same):** dark stained plywood walls with rich wood grain,
worn brown leather chair at the left edge, jute rug on concrete floor, soft
daylight from camera-left. The dark textured set is what makes the output read
as a real room — flat white walls made everything look dull and AI.

**The base outfit (reused across the base-5 reel):** black turtleneck bodysuit,
black mini skirt with thin belt, sheer black tights. Boots/coats/bags change per
look. Base shot with no shoes = tights only, bare feet in tights on the rug.

**QA before moving on:** garment identity (right coat? right boots? bag visible?
one bag only?), face matches master, proportions (~7 heads tall), no extra items
snuck in. Max 3 still-fix attempts per look.

---

## 5. Locked-camera outfit swaps (for jump-cut reels)

**Problem found Oct 20:** extending each look from a *different* master moved the
camera — her position, the wall panels and the chair wandered between shots, so
jump cuts didn't work.

**Fix:** pick ONE frame as the master frame (for the base-5 reel: the L5 frame).
Generate every other look as an edit of that exact image, changing only the
outfit. Camera, framing, pose, face and room stay pixel-identical.

**Locked swap prompt (exact):**

```
Edit Image 1. Keep the camera position, framing, her position in the frame,
her pose, her face, her matte-natural skin, her hair, and the ENTIRE room
pixel-identical to Image 1 — change ONLY the clothing and accessories named.
No text.
```

Then name the replacement pieces from the product crops, e.g.:

```
Replace her jacket, bag and boots with: Image 2's black leather biker jacket
with a DEEPLY EMBOSSED CROCODILE TEXTURE, gold zips and belted waist,
Image 3's black lace-up combat boots with gold studs and GOLD GLITTER TOE CAPS,
and Image 4's black crystal clutch with a chunky silver chain handle held
in her right hand. Under the jacket: the black base (black turtleneck bodysuit,
black mini skirt, sheer black tights).
```

**Figure warning:** an edit can slim her figure. If it does, redo with this line
added: `CRITICAL: keep her BODY SHAPE exactly as in Image 1 — same curvy figure,
same wide hips, same proportions; do NOT slim her down.`

---

## 6. Face refinement (optional polish — use with care)

If a finished still's face is slightly glossy or soft, refine it as its own
high-resolution crop against the master:

```
Enhance this exact photo crop. Keep the composition, angle, expression,
hair and framing IDENTICAL — do not move or resize anything.
Only restore her skin to match Image 2's finish: visible fine pores
and real skin texture, SOFT MATTE-NATURAL, less sheen on the forehead
and cheeks, no gloss, no beauty filter. Same woman, same face. No text.
```

**⚠️ Ghosting warning (learned the hard way, Oct 20):** the refinement
re-renders the crop, so the face can shift a few pixels. Pasting it back over
the full image with a feathered mask produced a translucent double-brow ghost
on 5 of 6 finals. The composites were deleted. Rule: **if the extension is
clean, ship the extension — do not composite.** Only composite if you align the
crop first, and inspect the result zoomed in before showing anyone.

---

## 7. The realism rules (the actual strategy, distilled)

These are the rules that took the model from "AI made" to realistic:

1. **Reference images, not text, carry identity.** One face reference per
   generation. Text alone drifts.
2. **Extend from a close portrait; never redraw the full body.** Face inherits
   the master's photographic finish.
3. **Matte skin.** Soft matte-natural, visible fine pores, only a faint natural
   sheen. The big glossy highlight band reads "AI made". (The dewy/glossy
   language was fine for the masters themselves but poison in full-body shots.)
4. **Bright, even, high-key daylight.** Dark/moody cinematic light = render look.
5. **Real proportions.** Head ≈ 1/7.5 of total height; long torso and legs.
   Close-portrait extensions default to a big head (~1/5) — correct it in the
   prompt.
6. **Tight framing.** Head near the top edge, feet near the bottom. Wide
   framing with empty wall reads distant and flat.
7. **Textured set, directional light.** Dark stained plywood + worn leather
   chair + jute rug; daylight from the left. Flat white walls = dull output.
8. **4K, no post-processing.** No added grain, no unsharp mask, no saturation
   grade on stills. The generator's output is the final.
9. **Never use another person's photo as a style reference.** It contaminates
   identity — the model borrowed the reference creator's face and hairstyle.
10. **One locked camera for reels.** All looks as edits of one master frame.

**Words that hurt (never in prompts):** cinematic, ultra-detailed, 8K, flawless,
perfect skin, bokeh, studio, dramatic lighting, masterpiece, visible pores,
sensor noise, film grain (as a prompt instruction).

---

## 8. Video — Omni Flash (image-to-video)

**Tool:** Google Omni Flash via the Interactions API. Script:
`looks/look-01/notes/omni_interactions.py`, run from the try-ons folder:
`python3 omni_interactions.py <image> "<prompt>" <out.mp4>`

- Output: **10s, 720×1280, H.264/AAC, silent.**
- Do NOT use Veo 3.1 for people — it blocks people on this key.
- Do NOT use `gemini_video.py animate-omni` (wrong API, 400 error).
- **Tier 1 cap: 20 video requests/day (hard).** A spend-based 429 can also hit
  mid-run and clears within minutes.
- Strip the silent AAC track before concatenating clips.

**Motion prompt format (exact):**

```
[One simple action]. Static tripod camera, no camera movement,
natural daylight, realistic iPhone footage.
```

**The six motion prompts used for the base-5 reel:**

| Clip | Prompt |
|---|---|
| Base (snap) | "She looks at the camera, raises her right hand to chest height and SNAPS her fingers once with a confident smile, then lowers her hand and settles, presenting her plain base outfit. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |
| L1 — Aicha trench | "She stands confidently in the trench coat, one hand on her hip, small weight shift from one foot to the other, slight smile at the camera, coat swaying gently. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |
| L2 — Croc biker | "She shifts her weight, turns slightly to one side then back to the camera, chin up, confident expression, the clutch steady in her hand. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |
| L3 — Red fox parka | "She sways gently in the big fur coat, soft smile, touches the coat front with one hand, confident warm energy, hair moving slightly. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |
| L4 — Cropped fox | "She raises one hand and SNAPS her fingers once, then settles with a hand on her hip, small weight shift, soft smile, the satin clutch steady in her other hand. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |
| L5 — Vixen | "She raises one hand and SNAPS her fingers once with a serious confident gaze, then shifts her weight, small turn of the shoulders, the pink bag steady in her other hand. Static tripod camera, no camera movement, natural daylight, realistic iPhone footage." |

**Motion rules:** one simple action per clip, confident energy, hair moving,
real smile, sharp turns. Never animate a seated model (Omni stands them up —
wasted generation). Max 2 video generations per look; if both fail, stop and flag.

**The snap transition:** the base clip's finger snap is the cut point into
outfit 1. Any clip can carry a snap at the start so every outfit switch cuts
on a snap.

**Delivery:** clips go out **full-length, untrimmed, silent, no grade** — the user
trims and merges in CapCut and adds trending audio in-app. Never bake in music
or text. Show every raw clip before any assembly.

---

## 9. What failed (do NOT copy these)

- **Full-body generation from a face sheet alone** — waxy face, gloss band,
  glassy eyes, dark moody light.
- **Another creator's frame as a "style reference"** — identity contamination.
- **Grain/sharpen/grade post-processing on stills** — mottled AI texture.
- **Face-swap compositing without alignment** — double-brow ghosting.
- **Different master per look** — camera drift, unusable jump cuts.
- **Pasted best-practice notes about "visible pores / sensor noise"** — the
  texture language fought the beauty look he actually wanted.
- **Higgsfield** — not connected; his trial was cancelled Oct 11, 2026. Ignore
  any third-party note claiming otherwise.

---

## 10. Costs (observed)

| Item | Cost |
|---|---|
| Master portrait / try-on still (4K) | cents each |
| Omni Flash clip (10s) | ~$1.30 |
| Full base-5 reel redo (6 stills + 6 clips) | under $9 |
| Credits on hand | ~$1,700 Google credits (video budget is a non-issue) |
| Apify Amazon scraper | free plan ($5/mo credits; datasets keep 7 days — save locally) |

---

## 11. File inventory

| Path | Contents |
|---|---|
| `workspace/fashion-channel/assets/face_sheet_curvy_v3.png` | Base identity |
| `workspace/fashion-channel/assets/master_batch/master_1..6.png` | Approved master portraits |
| `workspace/goals/ai-fashion-content-channel/outfits/his-tryons/base5/` | Product crops (`*.jpg`), first-try stills (`b5_*.png`, `f_l*.png`) |
| `.../base5/locked/` | Locked-camera finals (`k_base.png`, `k_l1.png`–`k_l4.png`; L5 = `f_l5.png`) |
| `.../base5/vidbuild/` | Raw clips (`raw2_*.mp4` = locked set; `raw_*.mp4` = first set, superseded) |
| `.../base5/clarity_test/` | The Oct 20 experiments (plywood set, glow/clean tests) |
| `workspace/goals/ai-fashion-content-channel/looks/look-01/notes/omni_interactions.py` | Omni video script |
| `workspace/goals/ai-fashion-content-channel/model-realism-prompt.md` | Earlier condensed version of this playbook |
