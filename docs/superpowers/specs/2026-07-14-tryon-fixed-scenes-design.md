# Try-On Fixed Scene Plates — Design

**Date:** 2026-07-14
**Status:** Approved (pending implementation plan)

## Problem

Scene variations in Virtual Try-On look unrealistic and inconsistent:

1. **Scenes never repeat.** The 20 scene PNGs in `assets/scenes/` are UI thumbnails only. The client sends a scene *name string* to `gemini-virtual-tryon`, and `buildTryOnVariationPrompt` (tryon-helpers.ts) asks Gemini to invent the scene from text — a new background on every generation that never matches the thumbnail the user tapped.
2. **Camera angle / compositing looks fake.** The composition rules are generic ("eye-level, 10–15 feet") for all scenes. Gemini guesses the ground plane, perspective, and lighting of a scene it is simultaneously inventing, producing the "pasted, floating, mismatched lighting" look.
3. **Scene catalog doesn't make sense.** Several scenes (Ancient Ruins, Futuristic Cityscape, Brutalist Concrete Architecture) aren't places people photograph outfits.

## Decisions

- **Architecture:** Reference-image compositing. Each scene becomes a fixed, pre-generated 3:4 "background plate" stored in Supabase Storage. The Edge Function sends `[personImage, scenePlateImage, prompt]` to Gemini: place this person into this exact environment.
- **Catalog:** Replace all scenes except Neutral Studio with 14 curated scenes modeled on the world's most-photographed outfit spots. Neutral Studio stays on the existing background-lock path (no plate).
- **Ambience:** Per-scene `empty` vs `sparse-life` tier (see below) so busy locations don't look post-apocalyptic while keeping compositing unambiguous.

## Design

### 1. Scene catalog (single source of truth)

A shared catalog keyed by **stable slug ids**, replacing the two drifting name lists (`SceneSelector.tsx` SCENES and `index.ts` AVAILABLE_TRYON_SCENES):

```ts
{
  id: 'soho-street',
  name: 'Downtown SoHo Street',
  plateUrl: '<Supabase Storage public URL>',
  placement: 'standing on the sidewalk, ~3m from camera',
  camera: 'eye-level, 50mm, soft morning side-light from the left',
  ambience: 'sparse-life', // or 'empty'
}
```

The client sends the slug; the Edge Function resolves slug → plate URL + metadata. Display names can change without breaking the API contract.

### 2. Storage & thumbnails

- Public Storage folder/bucket `tryon-scenes/` with one 3:4 plate per scene (≥1024×1365), uploaded once. User generates plates from the prompts in this doc.
- Bundled thumbnails in `assets/scenes/` are regenerated as downsized copies of the actual plates so the thumbnail matches the result.

### 3. Edge Function change (core)

In `generate_variation` when `targetScene` is set:

- Resolve slug → plate URL; fetch via `urlToBase64` **with status/content-type validation** (a 404 body base64'd as a fake image caused the May variation 500s — do not repeat).
- Call Gemini with `[personImagePart, scenePlatePart, prompt]`.
- Scene prompt: "The second image is the exact background environment. Recreate this environment faithfully as the photo's location. Place the person from the first image into it, {placement}. Match the plate's camera: {camera}. Align feet to the visible ground plane, cast contact shadows, relight the person to the plate's light direction and color temperature. The person from the first image is the only foreground subject. Keep all background people from the second image exactly as they are — do not sharpen, redraw, or add faces."
- Identity/body fidelity clauses unchanged.

### 4. Ambience tiers

- **EMPTY (8):** neutral-studio, santorini-steps, amalfi-terrace, desert-palms, flower-field, private-jet, hotel-staircase, beach-boardwalk. These locations read "premium at sunrise" when empty.
- **SPARSE-LIFE (7):** soho-street, paris-cafe, dumbo-cobblestone, boutique-street, neon-crossing, rooftop-bar, museum-steps. Background extras with strict rules: far mid-ground only, out of focus, facing away or in profile, no readable faces, ~2 m clear zone around the standing spot.

Rationale: fully empty busy locations look eerie; crowded plates cause Gemini to redraw small faces (uncanny artifacts) and create subject ambiguity. Faceless, defocused extras give life with nothing to degrade.

### 5. Out of scope

No scene-picker UI redesign, no new DB tables (catalog is code), no changes to pose/color/angle variation paths.

## Plate generation prompts

Each scene = scene prompt + shared PLATE SPEC + one ambience block. Generate 3:4 portrait ≥1024×1365, save as `<slug>.png`, generate 2–3 candidates and keep the cleanest standing zone.

### Shared PLATE SPEC (append to every prompt)

> Photorealistic professional background plate for fashion-photo compositing. Shot on a full-frame camera at standing eye level (about 1.5 m), 50 mm lens, natural perspective, straight verticals. Vertical 3:4 portrait framing. Leave a completely clear, unobstructed standing area on the ground in the center of the lower third of the frame — no objects, clutter, shadows of objects, or puddles there; a person will be composited standing on that spot. Ground plane clearly visible with realistic texture. Sharp focus in the foreground and mid-ground with gentle natural falloff to the background. Editorial photography quality, realistic colors, no heavy filters. Absolutely no readable text, signs with legible words, watermarks, logos, or borders.

### Ambience blocks

> **EMPTY:** No people or animals anywhere in the frame.

> **SPARSE-LIFE:** A few pedestrians in the far background only — small in frame, softly out of focus, facing away or in profile, no readable faces, none within several meters of the empty foreground standing spot.

### Scene prompts

**1. `soho-street` — Downtown SoHo Street** *(SPARSE-LIFE)*
> A quiet downtown New York SoHo-style street: historic cast-iron building facades with tall arched windows, dark elegant storefronts, iron fire escapes, a vintage streetlamp, bluestone sidewalk meeting a cobblestone road edge. Soft mid-morning sunlight raking in from the left with long gentle shadows.

**2. `paris-cafe` — Parisian Café Terrace** *(SPARSE-LIFE)*
> A Parisian sidewalk café terrace on a Haussmann-style corner: rattan bistro chairs and small round marble tables lined along a cream limestone facade with wrought-iron balconies, a deep-red café awning overhead, wide clean pavement in front. Warm late-afternoon golden light from the right.

**3. `dumbo-cobblestone` — Cobblestone Bridge Street** *(SPARSE-LIFE)*
> A historic cobblestone street running between old red-brick warehouse buildings, with the massive stone tower and steel cables of a grand suspension bridge framed perfectly in the gap between the buildings in the background. Soft early-morning light, slightly cool and clear.

**4. `hotel-staircase` — Grand Hotel Staircase** *(EMPTY)*
> The lobby of a grand five-star hotel: a sweeping marble staircase with a polished brass railing curving down toward the camera, a crystal chandelier glowing warmly above, cream marble floor with subtle veining filling the foreground. Warm, soft interior lighting with gentle highlights on the marble.

**5. `boutique-street` — Designer Shopping Street** *(SPARSE-LIFE)*
> A sunlit luxury shopping street: elegant designer boutique storefronts with tall pristine glass windows and light stone facades, manicured palm trees along the curb, a wide immaculate sidewalk. Bright late-morning sunshine, crisp shadows, saturated blue sky.

**6. `private-jet` — Private Jet at Sunset** *(EMPTY)*
> A sleek white private jet parked on an airport tarmac at golden hour, its boarding stairs lowered and facing the camera at a slight angle, smooth tarmac filling the foreground, a warm orange-and-pink sunset sky with soft clouds behind the aircraft. Low warm sun creating a gentle glow on the fuselage.

**7. `santorini-steps` — Santorini Steps** *(EMPTY)*
> A whitewashed Cycladic village in Greece: smooth white plastered steps and curved walls, a blue-domed chapel just behind, magenta bougainvillea spilling over a wall, the deep-blue sea and caldera far below in the background. Soft clear early-morning light.

**8. `beach-boardwalk` — Golden Hour Boardwalk** *(EMPTY)*
> A rustic wooden boardwalk crossing pale soft sand toward a calm turquoise sea, a few palm fronds entering the frame edges, the sun low over the water at golden hour with a warm shimmering reflection. Gentle warm backlight with soft sky gradient.

**9. `amalfi-terrace` — Coastal Lemon Terrace** *(EMPTY)*
> A Mediterranean stone terrace on the Italian coast: lemon trees in large terracotta pots, a weathered stone balustrade overlooking a turquoise bay, a pastel cliffside village tumbling to the sea in the distance. Bright soft late-morning light, airy and warm.

**10. `desert-palms` — Golden Desert** *(EMPTY)*
> A Palm Springs-style desert at golden hour: pale sand and scattered stones, a few tall sculptural fan palms, hazy purple mountains on the horizon, a warm pink-and-gold sky. Long soft shadows from a low warm sun.

**11. `flower-field` — Blooming Flower Field** *(EMPTY)*
> A blooming lavender field with neat purple rows receding toward soft golden hills, a clear packed-earth path running up the center foreground, low evening sun backlighting the blossoms with a warm glow and floating pollen light.

**12. `neon-crossing` — Neon City Night** *(SPARSE-LIFE)*
> A Tokyo-style city crossing at night: towering buildings covered in colorful glowing neon and LED panels rendered as abstract shapes and bokeh (no legible words), rain-damp asphalt reflecting pink, cyan, and orange light, a zebra crosswalk stretching through the foreground. Vivid but balanced night exposure.

**13. `rooftop-bar` — Rooftop Bar at Night** *(SPARSE-LIFE)*
> An upscale rooftop lounge at night: warm low string lights and soft lounge lighting, sleek modern furniture kept to the frame edges, a glass balustrade behind which a glittering city skyline stretches out in creamy bokeh. Smooth stone floor in the foreground, intimate warm-vs-cool light contrast.

**14. `museum-steps` — Grand Museum Steps** *(SPARSE-LIFE)*
> The broad stone steps of a grand neoclassical museum: wide pale granite steps rising toward massive columns and an ornate facade, the steps filling the lower half of the frame with a clear landing in the foreground. Warm late-afternoon light washing across the stone from the left.

## Plate acceptance checklist (per generated image)

- [ ] 3:4 portrait, ≥1024×1365
- [ ] Clear, unobstructed standing zone in lower-third center
- [ ] Ground plane visible and textured
- [ ] Eye-level perspective, straight verticals
- [ ] No legible text/logos anywhere
- [ ] Sparse-life scenes: no readable faces, no one near the standing spot
- [ ] Light direction obvious (needed for relighting the person)
