# Reliable Gem: Design Spec

Date: 2026-11-11
Status: approved direction (audit of 2026-11-11), not yet implemented
Plans: `docs/superpowers/plans/2026-11-11-gem-phase{1..6}-*.md`

## Goal

Gem's outfit recommendations (weekly planner and chat) never break a hard rule, for men and women, and the chat behaves like ChatGPT or Claude: it streams, remembers what it showed, and is driven by the model rather than by canned replies.

"Reliable" is defined as two measured numbers:

1. **Hard-rule violations: 0** across the evaluation set (Phase 1).
2. **Acceptance rate**: share of proposed outfits the user saves or confirms as worn. Tracked, no fixed target yet.

Taste is subjective and is not claimed to reach 100%.

## Hard rules (the definition of a violation)

An outfit violates a hard rule when any of these is true:

| Code | Rule |
|---|---|
| `composition` | Not exactly one of: top + bottom, dress, outfit set; or missing footwear; or a duplicated core slot. |
| `gender` | Contains an item whose effective gender is the opposite of a male or female user's. |
| `formality_band` | A core item or footwear is outside the day's formality band. |
| `formality_spread` | Core items and footwear differ by more than 1 formality level. |
| `warmth_band` | A core item is outside the day's warmth band. |
| `outerwear_required` | The day requires outerwear, the wardrobe has eligible outerwear, and none is included. |
| `activity` | An athletic, swim, lounge or sleep item on a day whose activity is `everyday`. |
| `modesty` | User priority `modest` and a core item has `coverage: low`. |
| `rotation` | A top, bottom, dress or set used more than twice in the week, or an identical core outfit repeated. |
| `ownership` | The planner references an item that is not in the user's wardrobe. |

A day the wardrobe genuinely cannot dress is an **honest gap**, not a violation, provided the reason is stated (for example "no shoes at formality 4-5").

## Stylist attributes

Every wardrobe item resolves to a `StylistAttributes` record:

```ts
interface StylistAttributes {
  formality: 1 | 2 | 3 | 4 | 5;   // 1 athletic/lounge, 2 casual, 3 smart casual, 4 business, 5 formal/evening
  warmth: 1 | 2 | 3 | 4 | 5;      // 1 hot weather only ... 5 deep winter
  colorFamily: 'black' | 'white' | 'grey' | 'beige' | 'brown' | 'blue' | 'green'
             | 'red' | 'pink' | 'yellow' | 'orange' | 'purple' | 'metallic';
  colorValue: 'light' | 'mid' | 'dark';
  isNeutral: boolean;             // black, white, grey, beige, brown, navy, denim blue
  patternScale: 'solid' | 'small' | 'bold';
  statement: boolean;
  coverage: 'low' | 'medium' | 'high';
  activity: 'everyday' | 'athletic' | 'swim' | 'lounge' | 'sleep';
  effectiveGender: 'male' | 'female' | 'unisex' | 'unknown';
  source: 'override' | 'model' | 'heuristic';
}
```

Resolution order, per field: user override, then model-derived value, then a deterministic heuristic. The heuristic always produces a value, so the engine never runs on missing data.

- **Model-derived values** live at `fashion_items.style_attributes.categorization.stylist`. New items get them from the vision prompt; existing items are backfilled by a text-only model call over the stored analysis (no image re-upload).
- **User overrides** live in the existing `user_favorites.attribute_overrides` JSON under new keys `formality`, `warmth`, `gender`. No migration is needed: the column's check constraint only requires an object under 2,000 bytes.
- **Effective gender**: stored `gender_target` if male, female or unisex; otherwise explicit words in the title; otherwise implied by garment type (dress, skirt, heels, blouse, bra imply female; tie, boxer, men's suit imply male); otherwise unknown. Unknown items remain allowed.

## Day requirements

Each planned day resolves to a `DayRequirement` computed in code from the weekly context, the numeric forecast, and the profile.

Formality bands (an event overrides the dress code for that day; travel overrides both):

| Context | Band |
|---|---|
| Non-work day, no event | 2-3 |
| casual | 2-3 |
| smart-casual | 3-3 |
| business-casual | 3-4 |
| business-professional | 4-5 |
| formal | 5-5 |
| uniform | 2-3 (workdays are not planned; the day is labelled "Uniform day") |
| surprise-me | 2-4 |
| meeting, dinner, date-night, worship | 3-4 |
| presentation, interview, wedding-party | 4-5 |
| errands | 2-2 |
| beach, outdoors | 1-2 |
| flight-day, road-trip | 2-2 |
| city-break | 2-3 |
| business-trip | 3-4 |

Warmth bands from the mean of the day's high and low in °F:

| Mean °F | Warmth band | Outerwear required |
|---|---|---|
| 80 and above | 1-2 | no |
| 65-79 | 1-3 | no |
| 50-64 | 2-4 | if low is under 50 |
| 35-49 | 3-5 | yes |
| under 35 | 4-5 | yes |
| no forecast | 1-5 | no |

Outerwear is also required when the chance of rain is 60% or more. Activity is `swim` for beach, `athletic` for outdoors, otherwise `everyday`.

## Planner engine

Pipeline, all in `src/features/stylist/`:

1. **Resolve** attributes for every item; **filter** by gender.
2. **Generate candidates** per day: every valid top + bottom, dress, or set, each with footwear, that passes all hard rules. Each slot is pre-ranked to its best 12 items; the best 8 outfits per day are kept.
3. **Score** each candidate 0-100 on soft criteria: colour harmony, pattern mixing, style coherence, the event's desired look, the user's preferred styles and colours, freshness (not recently worn).
4. **Assign the week** so no rotation rule is broken, taking the scarcest days first. Violations are resolved by choosing another candidate, never by deleting items.
5. **Choose and explain**: one model call receives the top 3 valid candidates per day and returns, per day, the chosen index, a name, and a one-to-two sentence rationale. If the call fails or its choice breaks rotation, the engine's own pick stands with a templated rationale.
6. **Finish**: add required outerwear and at most one bag deterministically; report honest gaps with reasons.

Because the model only ever chooses among pre-validated candidates, a hard-rule violation cannot come from the model.

The same engine serves chat (`build_outfit` tool, single day) and per-day regenerate.

## Wear tracking

`planned_outfits` gains `worn_status` (`worn`, `changed`, `skipped`, or null) and `worn_confirmed_at`. Freshness and rotation read the last 21 days and ignore `skipped`. The prompt appears in the app on the day card and planner sheet. The home-screen widget is out of scope (native code on two platforms).

## Chat architecture

Behind a flag `EXPO_PUBLIC_GEM_AGENT_V2` until the evaluation set passes; the current path remains as fallback.

- **Real system instruction** sent as `systemInstruction`, with a dynamic context block (date, profile, memory, wardrobe overview by category) appended. Nothing is pasted into user messages.
- **Tool calling**, executed on the client:

| Tool | Purpose |
|---|---|
| `search_wardrobe` | Filtered lookup of owned items; returns ids and attributes. |
| `build_outfit` | Runs the engine for one occasion or date; returns up to 3 validated candidates. |
| `search_products` | Shopping search through the existing `fashion-search` path; renders the product grid, with optional follow-up chips. |
| `get_weather` | Forecast for a date. |
| `get_planner` | Planned outfits in a date range. |
| `present_outfit` | Renders an outfit card from item ids plus optional shopping suggestions, with a rationale and optional follow-up chips. |
| `ask_choice` | Renders a question with tappable options. |
| `start_week_plan` | Opens the existing weekly intake pills. |

- **The model sees what the user saw.** Every assistant message stores a `modelContext` string describing its cards (item ids and names, product titles, plan summary). History is rebuilt from it.
- **History window**: last 30 messages, capped at 12,000 characters, plus the existing long-term `gem_memory`.
- **Streaming everywhere**, including outfit replies; the request is abortable.
- **No canned interception.** The vague-opener funnel and the typed shopping-clarification state machine are removed from the V2 path; the model asks its own questions through `ask_choice`.
- **Voice**: adaptive length (short by default, longer when asked why), markdown allowed, fashion scope kept.
- **Daily cap** (decided 2026-11-11): `CHAT_DAILY_MESSAGE_LIMIT` stays at 300 and counts only messages the user sends. Tool-round requests (whose last turn is a function response) go to a separate counter, allowed while it is under 3 times today's message count, so one typed message can use up to 3 extra rounds. Worst case per user per day: 300 messages plus 900 rounds.

## UI changes

Chat: stop button; long-press actions (copy, regenerate, edit and resend); markdown; intro text streamed above the outfit skeleton; follow the stream only when the user is at the bottom, with a jump-to-latest button; tool status lines; thumbs with a one-tap reason on outfit cards; follow-up chips; reply-to-outfit.

Wardrobe: formality, warmth and gender editable on the item; a "check these items" queue for low-confidence attributes.

Planner: "Did you wear this?" on the day card; "Try another look" per day.

Profile: an optional, skippable "Styling details" screen (body type, height, colouring, modesty, heel tolerance), editable later. Stored in `profiles.style_preferences.stylingDetails`. Body details are only ever used to suggest flattering proportions; Gem never comments negatively on a body.

## Constraints

- React Native APIs only; no browser APIs.
- All model calls go through the `gemini-chat` Edge Function; no client API key.
- Verify the Gemini function-calling and streaming wire format against current documentation before coding against it.
- Preserve uncommitted user changes; stage only the files a task names.
- Tests: `CI=true npx jest <path> --runInBand --forceExit` (plain `npm test` hangs).
- Each phase is its own branch off the current integration branch.
- No paid model or image tests without asking the user first.

## Out of scope

Home-screen widget interaction; server-side planning; changing the try-on, search ranking, or avatar systems; a model change (the model id stays configurable and is evaluated with the Phase 1 set).
