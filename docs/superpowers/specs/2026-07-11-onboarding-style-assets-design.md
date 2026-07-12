# Onboarding Style Assets — Design

Date: 2026-07-11
Status: Approved by user

## Goal

Replace the 8 hardcoded onboarding styles with 15 new curated styles using the
images in `assets/glook-style-assets/` (15 styles × male/female = 30 PNGs), and
make the styles screen open fast.

## Decisions (user-confirmed)

1. **Replace with all 15** — the old 8 styles are fully superseded. Overlapping
   ids (`casual`, `professional`, `bohemian`, `minimalist`, `vintage`,
   `glamorous`, `athleisure`, `streetwear`) keep their exact id strings, so
   already-saved profiles still match.
2. **Downscale + lazy-load** — optimize assets and virtualize rendering.
3. **Readable tokens for multi-word styles** — store `smart casual` /
   `quiet luxury` (space-separated), because the stored token is fed raw into
   search queries (`discoverFeedService.ts:266`) and personalization prompt
   text (`personalization.ts:215`). Single-word ids stay as-is.
4. **Ordering: most common first** — Casual → Smart Casual → Streetwear →
   Minimalist → Classic → Athleisure → Professional → Preppy → Vintage →
   Bohemian → Edgy → Romantic → Glamorous → Quiet Luxury → Eclectic.

## Architecture

### 1. Asset optimization

- Source PNGs are 700×700, ~500KB each (~15MB total). Cards render at
  ~180px wide, so 400×400 is sufficient for 2–3× retina.
- Produce optimized copies into `assets/styles/` (the folder the component
  already loads from): `sips` resize to 400×400, then `pngquant`.
  Expected ~90–130KB each (~2–3MB total).
- Naming: `{id-slug}-{gender}.png` (e.g. `quiet-luxury-female.png`).
  Filenames stay hyphenated (filesystem convention); only the *stored token*
  uses spaces.
- Originals in `assets/glook-style-assets/` remain untouched.
- Delete the 8 old `assets/styles/*.png` pairs that the new set replaces
  (verified referenced only by `VisualJourney.tsx`).

### 2. Rendering (`src/components/onboarding/VisualJourney.tsx`)

- Replace `ScrollView` + `.map()` with `FlatList`:
  `numColumns={2}`, `initialNumToRender={6}`, `windowSize`,
  `maxToRenderPerBatch`, `removeClippedSubviews`.
  Only ~6 visible cards mount/decode on open.
- `allStyleCategories` becomes the 15 new entries with
  `{ id, label, description, maleImage, femaleImage }`. `require()` stays
  static per entry (Metro requirement).
- Props, selection behavior, and `onStylesSelect(styles: string[])` contract
  unchanged.

### 3. Second source of truth: `src/components/ui/SettingsModal.tsx:252`

- `styleOptions` is a second hardcoded `{id, label}` list that matches stored
  tokens by `===` to light up chips in settings. It MUST be updated to the
  identical 15 entries or settings silently stops reflecting onboarding
  choices.

### 4. Token format

| Style | Stored token |
|---|---|
| Casual | `casual` |
| Smart Casual | `smart casual` |
| Streetwear | `streetwear` |
| Minimalist | `minimalist` |
| Classic | `classic` |
| Athleisure | `athleisure` |
| Professional | `professional` |
| Preppy | `preppy` |
| Vintage | `vintage` |
| Bohemian | `bohemian` |
| Edgy | `edgy` |
| Romantic | `romantic` |
| Glamorous | `glamorous` |
| Quiet Luxury | `quiet luxury` |
| Eclectic | `eclectic` |

Spaces are safe in the key role: matching is exact string equality
(`.includes(option.id)`), and spaces read naturally in search/prompt text.

## Not in scope / not touched

- `OnboardingFlow.tsx`, `profileService.ts`, `personalization.ts`,
  `discoverFeedService.ts` — data contract (`string[]`) unchanged.
- Native/config files.
- Any migration of previously saved style arrays (old 8 ids remain valid).

## Data-flow trace (verified 2026-07-11)

| Consumer | Use | Format-sensitive? |
|---|---|---|
| `VisualJourney.tsx` | defines ids, stores on select | source of truth #1 |
| `SettingsModal.tsx:252` | chip matching by id | source of truth #2 — must match #1 |
| `SettingsModal.tsx:1009` | re-renders VisualJourney with saved styles | via #1 |
| `OnboardingFlow.tsx` | persists verbatim | no |
| `personalization.ts:215` | joins into prompt text | readable wins |
| `discoverFeedService.ts:266,275` | raw token as search query term | readable wins |
| `personalization.ts:182` | cache signature | no |

## Testing

- `npx tsc --noEmit` clean.
- Existing onboarding tests pass (`npm test`).
- Manual: styles screen opens without jank, all 15 render for both genders,
  selection persists to profile, settings chips reflect onboarding picks.
