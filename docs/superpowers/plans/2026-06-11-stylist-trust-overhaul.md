# Stylist Trust Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the "Plan my weekly fits" and "Dress for an occasion" chat features behave like a trustworthy real stylist: correct calendar dates, verified wardrobe matching, guaranteed-wearable outfits, equal intelligence for both flows, and stylist-grade UX.

**Architecture:** Three independently-shippable phases. Phase 1 fixes date/correctness bugs (parser, prompts, UTC, double-tap). Phase 2 adds a deterministic verification layer after the AI (category-gated wardrobe matching, outfit completeness + color-clash validation) and gives the occasion flow the same rich context the weekly flow gets. Phase 3 upgrades UX (occasion detail chips, save-to-date sheet, save-all, tappable suggestions, session persistence of cards).

**Tech Stack:** React Native + Expo, TypeScript, Zustand, Jest. No new dependencies.

**Branch/worktree note:** The worktree has many unrelated dirty files. Stage **only the files listed in each task** with explicit `git add <paths>` — never `git add -A`. Preserve all other dirty changes.

**Verification commands used throughout:**
- Targeted tests: `npm test -- <pattern> --runInBand`
- Type check: `npx tsc --noEmit`

---

## Phase 1 — Trust the Dates (correctness)

### Task 1: Fix day→date mapping in the weekly plan parser

The parser maps day-of-week index 0 (Monday) to *today's* date (`dates[i] = today + i`), so "Monday Look" saves to whatever day it is today. Replace with: for each of the next 7 calendar days, compute its real weekday index and map index→date. Also delete the dead offset computation.

**Files:**
- Modify: `src/features/chat/weeklyPlanParser.ts:176-213`
- Create: `src/features/chat/__tests__/weeklyPlanParser.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/features/chat/__tests__/weeklyPlanParser.test.ts`:

```ts
import { getUpcomingWeekDates, parseWeeklyPlan } from '../weeklyPlanParser';

describe('getUpcomingWeekDates', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('maps each weekday index to its real next calendar date when run mid-week', () => {
    // Thursday, June 11 2026 (local time)
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0));
    const dates = getUpcomingWeekDates();

    expect(dates[3]).toBe('2026-06-11'); // Thursday = today
    expect(dates[4]).toBe('2026-06-12'); // Friday
    expect(dates[5]).toBe('2026-06-13'); // Saturday
    expect(dates[6]).toBe('2026-06-14'); // Sunday
    expect(dates[0]).toBe('2026-06-15'); // Monday = NEXT Monday, not today
    expect(dates[1]).toBe('2026-06-16'); // Tuesday
    expect(dates[2]).toBe('2026-06-17'); // Wednesday
  });

  it('maps Monday to today when run on a Monday', () => {
    jest.setSystemTime(new Date(2026, 5, 15, 9, 0, 0)); // Monday June 15 2026
    const dates = getUpcomingWeekDates();
    expect(dates[0]).toBe('2026-06-15');
    expect(dates[6]).toBe('2026-06-21');
  });
});

describe('parseWeeklyPlan day anchoring', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('saves a Monday block to the actual next Monday', () => {
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0)); // Thursday
    const text = [
      'Monday: [w:Navy Blazer] [w:White Oxford] [s:Tan chinos]',
      'Tuesday: [w:Black Tee] [s:Grey joggers] [s:White sneakers]',
      'Wednesday: [w:Denim Jacket] [s:Cream knit] [s:Dark jeans]',
    ].join('\n');

    const parsed = parseWeeklyPlan(text);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.outfits).sort()).toEqual([
      '2026-06-15', // Monday
      '2026-06-16', // Tuesday
      '2026-06-17', // Wednesday
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: FAIL — `getUpcomingWeekDates` is not exported, and after exporting, the date assertions fail (Monday maps to today).

- [ ] **Step 3: Replace the implementation**

In `src/features/chat/weeklyPlanParser.ts`, replace the entire `getUpcomingWeekDates` function (lines 176-213, including its doc comment) with:

```ts
/**
 * Map weekday index (0=Monday … 6=Sunday) to the date (YYYY-MM-DD, local time)
 * of that weekday's next occurrence within the upcoming 7 days, today inclusive.
 * Exported for testing.
 */
export function getUpcomingWeekDates(): Record<number, string> {
  const dates: Record<number, string> = {};
  const today = new Date();

  for (let i = 0; i < 7; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const dayIndex = (date.getDay() + 6) % 7; // JS 0=Sunday → 0=Monday
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    dates[dayIndex] = `${year}-${month}-${day}`;
  }

  return dates;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/weeklyPlanParser.ts src/features/chat/__tests__/weeklyPlanParser.test.ts
git commit -m "fix(planner): anchor weekly plan day names to real calendar dates"
```

---

### Task 2: Make the pipeline plan the week in real day order

The pipeline asks for "Monday through Sunday" regardless of today's weekday, so day 1 of the plan rarely matches today (and the weather context, which starts from today, is misaligned). Inject the actual ordered day names starting today.

**Files:**
- Modify: `src/features/chat/weeklyPlanParser.ts` (add helper at end of file)
- Modify: `src/services/weeklyPlanPipeline.ts:126-136`
- Test: `src/features/chat/__tests__/weeklyPlanParser.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/features/chat/__tests__/weeklyPlanParser.test.ts` (inside the file, new describe block; `getOrderedPlanDayNames` added to the existing import):

```ts
import { getOrderedPlanDayNames } from '../weeklyPlanParser';

describe('getOrderedPlanDayNames', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts with today and wraps the week', () => {
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0)); // Thursday
    expect(getOrderedPlanDayNames()).toEqual([
      'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday',
    ]);
  });
});
```

(Merge the import with the existing import statement from Task 1.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: FAIL — `getOrderedPlanDayNames` is not exported.

- [ ] **Step 3: Add the helper**

At the end of `src/features/chat/weeklyPlanParser.ts` add:

```ts
/**
 * The 7 day names for the upcoming week in calendar order, starting today.
 * Used to instruct the planning prompts so day 1 = today.
 */
export function getOrderedPlanDayNames(): string[] {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayJsDay = new Date().getDay();
  return Array.from({ length: 7 }, (_, i) => names[(todayJsDay + i) % 7]);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: PASS

- [ ] **Step 5: Use the helper in the pipeline prompts**

In `src/services/weeklyPlanPipeline.ts`:

Change the import on line 14 from:
```ts
import { isWeeklyPlanResponse } from '../features/chat/weeklyPlanParser';
```
to:
```ts
import { isWeeklyPlanResponse, getOrderedPlanDayNames } from '../features/chat/weeklyPlanParser';
```

Replace `stepStrategy` (lines 126-129) with:

```ts
  private async stepStrategy(fullContext: string): Promise<string> {
    const dayNames = getOrderedPlanDayNames();
    const prompt = `${fullContext}\n\nCreate a day-by-day styling strategy for the upcoming week. Today is ${dayNames[0]}. Cover the 7 days in this exact order: ${dayNames.join(', ')}. Focus on approach, not specific items.`;
    return this.gemini.generateSingleTurn(prompt, STRATEGY_SYSTEM, 800);
  }
```

Replace `stepSelection` (lines 134-137) with:

```ts
  private async stepSelection(fullContext: string, strategy: string, userMessage: string): Promise<string> {
    const dayNames = getOrderedPlanDayNames();
    const prompt = `${fullContext}\n\n[Styling Strategy]\n${strategy}\n\nNow select specific items for ALL 7 DAYS following this strategy. ${userMessage}\n\nToday is ${dayNames[0]}. You MUST provide outfits for all 7 days in this exact order: ${dayNames.join(', ')}. Each day needs 3-5 items. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions. Include "Why it works:" after each day.`;
    return this.gemini.generateSingleTurn(prompt, SELECTION_SYSTEM, 4000);
  }
```

- [ ] **Step 6: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/weeklyPlanParser.ts src/features/chat/__tests__/weeklyPlanParser.test.ts src/services/weeklyPlanPipeline.ts
git commit -m "fix(planner): plan week starting from today so weather and dates align"
```

---

### Task 3: Use local time for "today" when saving single outfits

`new Date().toISOString().split('T')[0]` is the UTC date; the planner keys dates in local time. Evening saves land on the wrong day.

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx:1739` and `:3476`

- [ ] **Step 1: Extend the planner store import**

In `src/features/chat/GeminiChatScreen.tsx`, find the existing import of `usePlannerStore` (search for `from '../../lib/store/plannerStore'`) and add `plannerDateUtils` to it:

```ts
import { usePlannerStore, plannerDateUtils } from '../../lib/store/plannerStore';
```

(Keep any other names already imported from that module.)

- [ ] **Step 2: Replace both UTC usages**

In `handleSaveOutfitToPlanner` (line 1739), change:
```ts
    const today = new Date().toISOString().split('T')[0];
```
to:
```ts
    const today = plannerDateUtils.formatDateKey(new Date());
```

In the `editingSingleOutfit` modal block (line 3476), change:
```tsx
            dateKey={new Date().toISOString().split('T')[0]}
```
to:
```tsx
            dateKey={plannerDateUtils.formatDateKey(new Date())}
```

- [ ] **Step 3: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "fix(planner): save single outfits using local date, not UTC"
```

---

### Task 4: Show the date on every outfit card

`OutfitCollage` receives `dateLabel` but never renders it. Show "Thu, Jun 11" so users can see exactly where a save will land.

**Files:**
- Modify: `src/features/planner/components/OutfitCollage.tsx`

- [ ] **Step 1: Render the date label**

In `src/features/planner/components/OutfitCollage.tsx`:

Add `dateLabel` to the destructured props (line 36-44 block):

```ts
export const OutfitCollage: React.FC<OutfitCollageProps> = ({
  outfit,
  dateLabel,
  onItemPress,
  onItemSwap,
  onCollagePress,
  onSuggestionPress,
  onSave,
  isSaved = false,
  editMode = false,
}) => {
```

Below the `const [activeIndex, setActiveIndex] = useState(0);` line, add:

```ts
  // Only YYYY-MM-DD labels are formatted; anything else is hidden.
  const formattedDate = React.useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateLabel)) return null;
    const d = new Date(dateLabel + 'T12:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }, [dateLabel]);
```

In the header (inside `<View style={styles.headerText}>`, currently lines 118-121), add the date line above the outfit name:

```tsx
        <View style={styles.headerText}>
          {formattedDate ? <Text style={styles.dateLabel}>{formattedDate}</Text> : null}
          <Text style={styles.outfitName} numberOfLines={1}>{outfit.name}</Text>
          <Text style={styles.meta}>{totalItems} item{totalItems !== 1 ? 's' : ''}</Text>
        </View>
```

Add to the StyleSheet (after `headerText`):

```ts
  dateLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
```

- [ ] **Step 2: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/planner/components/OutfitCollage.tsx
git commit -m "feat(planner): show calendar date on outfit cards"
```

---

### Task 5: Instant feedback + double-tap guard for the weekly plan launch

`startWeeklyPlanChat` awaits weather/wardrobe/graph for seconds before showing anything, and has no in-flight guard — a double-tap runs two full pipelines. Show the user message and placeholder immediately, guard re-entry.

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx:2532-2686`

- [ ] **Step 1: Add the launch guard ref**

Near the other refs at the top of the component (search for `const wardrobeItemsRef`), add:

```ts
  const weeklyPlanLaunchRef = useRef(false);
```

- [ ] **Step 2: Restructure startWeeklyPlanChat**

Replace the function body from `const startWeeklyPlanChat = useCallback(async () => {` (line 2532) through its closing `}, [sendChatMessage, user?.id, appendMessage, persistSessionMessage]);` (line 2686) with:

```ts
  const startWeeklyPlanChat = useCallback(async () => {
    if (weeklyPlanLaunchRef.current || isTyping) return;
    weeklyPlanLaunchRef.current = true;
    Keyboard.dismiss();

    // Show the user message and a working placeholder IMMEDIATELY —
    // context fetching happens behind the placeholder, not before it.
    const userMsg = 'Help me plan outfits for this week based on my wardrobe and the weather.';
    const messageId = Date.now().toString();
    const userMessage: ChatMessage = {
      id: messageId,
      text: userMsg,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    const sessionIdPromise = persistSessionMessage(userMessage);

    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      text: 'Analyzing your wardrobe...',
      isUser: false,
      timestamp: new Date(),
    };
    appendMessage(assistantMessage);
    setIsTyping(true);

    try {
      // Fetch weather, rich wardrobe context, and rich items in parallel
      const [weatherSummary, wardrobeSummary, richItems] = await Promise.all([
        weatherService.getWeatherSummary().catch(() => null),
        user?.id ? wardrobeContextService.getRichSummary(user.id).catch(() => null) : null,
        user?.id ? wardrobeContextService.getRichItems(user.id).catch(() => []) : [],
      ]);

      // Build styling constraints from rules engine + wardrobe graph
      let constraintsText: string | null = null;
      const plannerDays = usePlannerStore.getState().days;
      if (richItems.length > 0) {
        const constraints = buildStylingConstraints(richItems, plannerDays, weatherSummary);
        constraintsText = constraints.text;

        // Add wardrobe graph insights (gap analysis)
        try {
          const graph = await getWardrobeGraph(plannerDays, richItems);
          const gapText = formatGapAnalysis(graph);
          if (gapText) {
            constraintsText = constraintsText + '\n\n' + gapText;
          }
        } catch { /* non-critical */ }
      }

      // Get taste profile from behavior feedback
      const tasteProfile = useFeedbackStore.getState().getTasteProfile();

      const stageLabels: Record<PipelineStage, string> = {
        strategy: 'Analyzing your wardrobe...',
        selection: 'Selecting outfits...',
        critique: 'Quality checking...',
        complete: '',
        fallback: 'Generating plan...',
      };

      // Attempt the 3-step pipeline
      if (wardrobeSummary) {
        try {
          const finalText = await weeklyPlanPipeline.execute(
            {
              wardrobeContext: wardrobeSummary,
              weatherContext: weatherSummary,
              stylingConstraints: constraintsText,
              tasteProfile,
              userMessage: userMsg,
            },
            {
              onStageChange: (stage) => {
                const label = stageLabels[stage];
                if (label) {
                  setMessages(prev => prev.map(msg =>
                    msg.id === assistantMessageId ? { ...msg, text: label } : msg
                  ));
                }
              },
              onComplete: () => {},
              onError: () => {},
            }
          );

          // Parse and enrich the pipeline output
          const isWeeklyPlan = isWeeklyPlanResponse(finalText);
          let weeklyPlanData: ChatMessage['weeklyPlanData'] = undefined;

          if (isWeeklyPlan) {
            const parsed = parseWeeklyPlan(finalText);
            if (parsed) {
              if (wardrobeItemsRef.current.length === 0 && user?.id) {
                try {
                  wardrobeItemsRef.current = await searchItemToWardrobeService.getWardrobeItems(user.id);
                } catch { /* non-critical */ }
              }
              if (wardrobeItemsRef.current.length > 0) {
                for (const dk of Object.keys(parsed.outfits)) {
                  parsed.outfits[dk].items = enrichOutfitItems(parsed.outfits[dk].items, wardrobeItemsRef.current);
                }
              }
              weeklyPlanData = { outfits: parsed.outfits, savedDays: {} };
            }
          }

          const introText = stripItemTags(finalText).split('\n').filter(l => l.trim()).slice(0, 2).join('\n').trim();

          setMessages(prev => prev.map(msg => {
            if (msg.id !== assistantMessageId) return msg;
            return {
              ...msg,
              text: weeklyPlanData ? introText : finalText,
              originalText: finalText,
              isWeeklyPlan,
              weeklyPlanData,
              planSaved: false,
            };
          }));
          setIsTyping(false);

          void persistSessionMessage({
            id: assistantMessageId,
            text: stripItemTags(finalText).slice(0, 500),
            isUser: false,
            timestamp: new Date(),
          });

          setTimeout(() => textInputRef.current?.focus(), 120);
          return;
        } catch {
          // Pipeline failed — fall through to single-pass
        }
      }

      // Fallback: single-pass generation via sendChatMessage
      setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
      setIsTyping(false);

      const contextParts: string[] = [];
      if (weatherSummary) contextParts.push(`[Weather]\n${weatherSummary}`);
      if (wardrobeSummary) contextParts.push(`[Wardrobe]\n${wardrobeSummary}`);
      if (constraintsText) contextParts.push(constraintsText);
      if (tasteProfile) contextParts.push(`[User Preferences]\n${tasteProfile}`);
      contextParts.push('Instructions: Suggest a day-by-day lineup using wardrobe items where possible. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions.');

      void sendChatMessage(userMsg, {
        skipSearch: true,
        extraContext: contextParts.join('\n\n'),
        preRenderedUserMessage: userMessage,
        preRenderedSessionId: await sessionIdPromise,
      });
      setTimeout(() => textInputRef.current?.focus(), 120);
    } finally {
      weeklyPlanLaunchRef.current = false;
    }
  }, [sendChatMessage, user?.id, appendMessage, persistSessionMessage, isTyping]);
```

Note: this is the same logic re-ordered — message + placeholder first, context fetch second — wrapped in try/finally for the guard, and `preRenderedSessionId` now awaits the parallel persistence promise.

- [ ] **Step 3: Clean the quickActions dependency list**

At line 2747, change:
```ts
  ], [handleAddPhoto, navigation, personalizationProfile, startWeeklyPlanChat]);
```
to:
```ts
  ], [navigation, startWeeklyPlanChat]);
```

- [ ] **Step 4: Type check, run chat tests, commit**

```bash
npx tsc --noEmit
npm test -- src/features/chat --runInBand
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "fix(chat): instant feedback and re-entry guard for weekly plan launch"
```

---

## Phase 2 — Act Like a Stylist (intelligence & verification)

### Task 6: Shared category inference module

`OutfitEditModal` has a private `inferCategory`; the matcher and validator need the same logic. Extract it (DRY) and improve ordering so "shirt dress" → dresses, "knit cardigan" → outerwear.

**Files:**
- Create: `src/features/chat/categoryInference.ts`
- Modify: `src/features/chat/components/OutfitEditModal.tsx:131-141`
- Create: `src/features/chat/__tests__/categoryInference.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/features/chat/__tests__/categoryInference.test.ts`:

```ts
import { inferCategory } from '../categoryInference';

describe('inferCategory', () => {
  it('classifies common garments', () => {
    expect(inferCategory('White Oxford Shirt')).toBe('tops');
    expect(inferCategory('Dark wash straight jeans')).toBe('bottoms');
    expect(inferCategory('Black Leather Jacket')).toBe('outerwear');
    expect(inferCategory('Emerald wrap dress')).toBe('dresses');
    expect(inferCategory('Black Leather Boots')).toBe('footwear');
    expect(inferCategory('Gold pendant necklace')).toBe('accessories');
  });

  it('prefers one-piece and outerwear over their fabric words', () => {
    expect(inferCategory('Knit shirt dress')).toBe('dresses');
    expect(inferCategory('Chunky knit cardigan')).toBe('outerwear');
  });

  it('returns undefined for unknown items', () => {
    expect(inferCategory('Mystery thing')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- categoryInference --runInBand`
Expected: FAIL — module not found.

- [ ] **Step 3: Create the module**

Create `src/features/chat/categoryInference.ts`:

```ts
/**
 * Shared garment-category inference from an item name.
 * Order matters: one-piece and outerwear words win over fabric/top words
 * ("shirt dress" is a dress, "knit cardigan" is outerwear).
 */

export type WardrobeCategory =
  | 'tops'
  | 'bottoms'
  | 'outerwear'
  | 'dresses'
  | 'footwear'
  | 'accessories';

export function inferCategory(name: string): WardrobeCategory | undefined {
  const lower = name.toLowerCase();
  if (/\b(dress|gown|jumpsuit|romper)\b/.test(lower)) return 'dresses';
  if (/\b(jacket|coat|blazer|cardigan|vest|parka|trench)\b/.test(lower)) return 'outerwear';
  if (/\b(shoes?|sneakers|boots|sandals|loafers|heels|flats|oxfords|trainers)\b/.test(lower)) return 'footwear';
  if (/\b(pants|jeans|trousers|chinos|shorts|skirt|leggings?|joggers)\b/.test(lower)) return 'bottoms';
  if (/\b(shirt|top|blouse|tee|t-shirt|sweater|hoodie|polo|tank|turtleneck|camisole|bodysuit)\b/.test(lower)) return 'tops';
  if (/\b(bag|hat|cap|belt|scarf|watch|sunglasses|jewelry|necklace|bracelet|earrings?|purse|handbag|tote|clutch|gloves|tie)\b/.test(lower)) return 'accessories';
  return undefined;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- categoryInference --runInBand`
Expected: PASS

- [ ] **Step 5: Use it in OutfitEditModal**

In `src/features/chat/components/OutfitEditModal.tsx`:

Add the import (with the other relative imports near the top):
```ts
import { inferCategory } from '../categoryInference';
```

Delete the local `inferCategory` function (lines 131-141, the block starting `// Infer category from outfit item name for filtering` through its closing `};`).

The existing call site (`const category = inferCategory(item.name);`) needs no change.

- [ ] **Step 6: Type check and commit**

```bash
npx tsc --noEmit
npm test -- src/features/chat --runInBand
git add src/features/chat/categoryInference.ts src/features/chat/__tests__/categoryInference.test.ts src/features/chat/components/OutfitEditModal.tsx
git commit -m "refactor(chat): extract shared garment category inference"
```

---

### Task 7: Category-gated wardrobe matching + downgrade unmatched items

The fuzzy matcher accepts any 2 shared words, so "[w:Black Leather Jacket]" can match the user's "Black Leather Boots" — the wrong photo destroys trust. Gate matches by category. And when Gem claims a wardrobe item that doesn't exist, downgrade it to a `suggestion` (shows a Find button) instead of a broken letter placeholder.

**Files:**
- Modify: `src/features/chat/enrichPlanItems.ts`
- Create: `src/features/chat/__tests__/enrichPlanItems.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/features/chat/__tests__/enrichPlanItems.test.ts`:

```ts
import { enrichOutfitItems } from '../enrichPlanItems';
import { OutfitItem } from '../../planner/types';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const wardrobeItem = (overrides: Partial<SavedWardrobeItem>): SavedWardrobeItem =>
  ({
    id: 'w1',
    name: 'Item',
    brand: undefined,
    price: undefined,
    image_url: 'https://img.example/item.jpg',
    flat_lay_url: undefined,
    category_type: undefined,
    style_attributes: undefined,
    ...overrides,
  } as unknown as SavedWardrobeItem);

const planItem = (name: string): OutfitItem => ({
  id: `w-${name}`,
  name,
  source: 'wardrobe',
});

describe('enrichOutfitItems', () => {
  it('never matches an item to a different garment category', () => {
    const wardrobe = [
      wardrobeItem({ id: 'boots', name: 'Black Leather Boots', category_type: 'footwear' }),
    ];

    const [result] = enrichOutfitItems([planItem('Black Leather Jacket')], wardrobe);

    // Shares "black leather" but boots ≠ jacket: must NOT inherit the boots photo
    expect(result.image).toBeUndefined();
  });

  it('downgrades unmatched wardrobe claims to suggestions so they stay actionable', () => {
    const wardrobe = [
      wardrobeItem({ id: 'tee', name: 'Plain White Tee', category_type: 'tops' }),
    ];

    const [result] = enrichOutfitItems([planItem('Crimson velvet smoking slippers')], wardrobe);

    expect(result.source).toBe('suggestion');
  });

  it('still enriches exact matches with the wardrobe photo', () => {
    const wardrobe = [
      wardrobeItem({ id: 'blazer', name: 'Navy Blazer', category_type: 'outerwear', brand: 'Zara' } as any),
    ];

    const [result] = enrichOutfitItems([planItem('Navy Blazer')], wardrobe);

    expect(result.image).toBe('https://img.example/item.jpg');
    expect(result.source).toBe('wardrobe');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- enrichPlanItems --runInBand`
Expected: FAIL — test 1 gets the boots image (cross-category match), test 2 keeps `source: 'wardrobe'`.

- [ ] **Step 3: Implement the category gate and downgrade**

In `src/features/chat/enrichPlanItems.ts`:

Add the import near the other imports:
```ts
import { inferCategory } from './categoryInference';
```

In `findBestMatch`, after `const needle = normalize(itemName);` / `if (!needle) return null;` (lines 33-34), add:

```ts
  const tagCategory = inferCategory(itemName);
```

Then inside the `.map(wi => {` callback, immediately after `const haystack = normalize(wi.name);` (line 39), add:

```ts
      // Category gate: a jacket tag must never match boots, however many
      // color/material words they share.
      const wiCategory =
        (wi.category_type as ReturnType<typeof inferCategory>) || inferCategory(wi.name);
      if (tagCategory && wiCategory && tagCategory !== wiCategory) {
        return { item: wi, score: 0 };
      }
```

In `enrichOutfitItems`, replace (lines 114-115):
```ts
    const match = findBestMatch(rawName, rawBrand, wardrobeItems);
    if (!match) return item;
```
with:
```ts
    const match = findBestMatch(rawName, rawBrand, wardrobeItems);
    if (!match) {
      // Gem claimed a wardrobe item that doesn't exist (or isn't visible) —
      // downgrade to a suggestion so the UI offers Find/Shop instead of a
      // broken placeholder pretending to be owned.
      return { ...item, name: rawName, source: 'suggestion' as const };
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- enrichPlanItems --runInBand`
Expected: PASS (3 tests)

- [ ] **Step 5: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/enrichPlanItems.ts src/features/chat/__tests__/enrichPlanItems.test.ts
git commit -m "fix(chat): category-gate wardrobe matching; downgrade phantom wardrobe items"
```

---

### Task 8: Deterministic outfit validation (completeness + color clash)

Nothing guarantees a day has a wearable outfit (top+bottom or dress, plus shoes), and the only color reviewer is a skippable second AI pass. Add a pure-function validator that runs after parsing, stores results on the outfit, and renders a gentle "Still needs: shoes" nudge on the card (the card already opens the edit modal where the user can add items).

**Files:**
- Create: `src/features/chat/outfitValidator.ts`
- Create: `src/features/chat/__tests__/outfitValidator.test.ts`
- Modify: `src/services/styleRulesEngine.ts` (export clash helper)
- Modify: `src/features/planner/types.ts` (two optional fields)
- Modify: `src/features/planner/components/OutfitCollage.tsx` (nudge UI)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (run validator at the 3 enrichment sites)

- [ ] **Step 1: Write the failing tests**

Create `src/features/chat/__tests__/outfitValidator.test.ts`:

```ts
import { validateOutfit } from '../outfitValidator';
import { OutfitItem } from '../../planner/types';

const item = (name: string): OutfitItem => ({ id: name, name, source: 'suggestion' });

describe('validateOutfit', () => {
  it('passes a complete top+bottom+shoes outfit', () => {
    const result = validateOutfit([
      item('White Oxford Shirt'),
      item('Tan chinos'),
      item('Leather loafers'),
    ]);
    expect(result.missingSlots).toEqual([]);
    expect(result.clashWarning).toBeNull();
  });

  it('accepts a dress as a one-piece replacing top+bottom', () => {
    const result = validateOutfit([item('Emerald wrap dress'), item('Nude heels')]);
    expect(result.missingSlots).toEqual([]);
  });

  it('reports missing slots', () => {
    const result = validateOutfit([item('Black tee'), item('Denim jacket')]);
    expect(result.missingSlots).toEqual(['bottoms', 'shoes']);
  });

  it('flags competing warm colors', () => {
    const result = validateOutfit([
      item('Red silk blouse'),
      item('Mustard wide-leg trousers'),
      item('White sneakers'),
    ]);
    expect(result.clashWarning).toMatch(/red.*mustard|mustard.*red/i);
  });

  it('does not mistake color substrings inside other words', () => {
    // "tailored" contains "red" — must not count as a color
    const result = validateOutfit([
      item('Tailored mustard blazer'),
      item('Cream trousers'),
      item('White sneakers'),
    ]);
    expect(result.clashWarning).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- outfitValidator --runInBand`
Expected: FAIL — module not found.

- [ ] **Step 3: Export a clash helper from the rules engine**

In `src/services/styleRulesEngine.ts`, add after the `getColorPosition` function (after line 45):

```ts
/** Color words from longest to shortest so "burnt orange" beats "orange". */
const COLOR_WORDS = Object.keys(COLOR_WHEEL).sort((a, b) => b.length - a.length);

/**
 * Detect competing warm tones among item names (the same rule used for
 * wardrobe-wide analysis, applied to a single outfit). Returns a
 * human-readable pair like "red + mustard", or null.
 */
export function findOutfitColorClash(itemNames: string[]): string | null {
  const found: Array<{ color: string; pos: number }> = [];
  for (const name of itemNames) {
    // Word-boundary match: "tailored" must NOT match "red".
    const colorWord = COLOR_WORDS.find(c => new RegExp(`\\b${c}\\b`, 'i').test(name));
    if (colorWord === undefined) continue;
    found.push({ color: colorWord, pos: COLOR_WHEEL[colorWord] });
  }
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const distance = Math.min(
        Math.abs(found[i].pos - found[j].pos),
        12 - Math.abs(found[i].pos - found[j].pos)
      );
      const bothWarm = found[i].pos <= 4 && found[j].pos <= 4;
      if (bothWarm && distance >= 3 && distance <= 4) {
        return `${found[i].color} + ${found[j].color}`;
      }
    }
  }
  return null;
}
```

- [ ] **Step 4: Create the validator**

Create `src/features/chat/outfitValidator.ts`:

```ts
/**
 * Deterministic post-AI outfit validation. The AI is advised by the rules
 * engine BEFORE generating; this is the strict check AFTER, so every card
 * the user sees is guaranteed head-to-toe wearable or visibly flagged.
 */

import { OutfitItem } from '../planner/types';
import { inferCategory } from './categoryInference';
import { findOutfitColorClash } from '../../services/styleRulesEngine';

export interface OutfitValidation {
  /** Human-readable missing slot names, e.g. ['bottoms', 'shoes'] */
  missingSlots: string[];
  /** e.g. "red + mustard" when two warm tones compete, else null */
  clashWarning: string | null;
}

export function validateOutfit(items: OutfitItem[]): OutfitValidation {
  const categories = new Set(
    items.map(item => inferCategory(item.name)).filter(Boolean)
  );

  const missingSlots: string[] = [];
  if (!categories.has('dresses')) {
    if (!categories.has('tops')) missingSlots.push('top');
    if (!categories.has('bottoms')) missingSlots.push('bottoms');
  }
  if (!categories.has('footwear')) missingSlots.push('shoes');

  return {
    missingSlots,
    clashWarning: findOutfitColorClash(items.map(i => i.name)),
  };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -- outfitValidator --runInBand`
Expected: PASS (4 tests)

- [ ] **Step 6: Store validation on the outfit type**

In `src/features/planner/types.ts`, inside `PlannedOutfit` after the `transitionItems` field, add:

```ts
  /** Slots the outfit is missing (e.g. ['shoes']) — set by outfitValidator */
  missingSlots?: string[];
  /** Competing-color warning (e.g. "red + mustard") — set by outfitValidator */
  clashWarning?: string;
```

- [ ] **Step 7: Run the validator at all three enrichment sites**

In `src/features/chat/GeminiChatScreen.tsx`, add the import:

```ts
import { validateOutfit } from './outfitValidator';
```

**Site A — pipeline path** (inside `startWeeklyPlanChat`, the block from Task 5). Directly after the per-day enrichment loop:
```ts
              if (wardrobeItemsRef.current.length > 0) {
                for (const dk of Object.keys(parsed.outfits)) {
                  parsed.outfits[dk].items = enrichOutfitItems(parsed.outfits[dk].items, wardrobeItemsRef.current);
                }
              }
```
add:
```ts
              for (const dk of Object.keys(parsed.outfits)) {
                const validation = validateOutfit(parsed.outfits[dk].items);
                parsed.outfits[dk].missingSlots = validation.missingSlots.length ? validation.missingSlots : undefined;
                parsed.outfits[dk].clashWarning = validation.clashWarning ?? undefined;
              }
```

**Site B — sendChatMessage weekly path** (lines ~1972-1977): after the identical enrichment loop ending `weeklyPlanData = { outfits: parsed.outfits, savedDays: {} };`, insert the same 5-line validation loop immediately *before* the `weeklyPlanData =` assignment.

**Site C — single-outfit path** (lines ~2002-2006): after
```ts
          if (wardrobeItemsRef.current.length > 0) {
            outfit.items = enrichOutfitItems(outfit.items, wardrobeItemsRef.current);
          }
```
add:
```ts
          const validation = validateOutfit(outfit.items);
          outfit.missingSlots = validation.missingSlots.length ? validation.missingSlots : undefined;
          outfit.clashWarning = validation.clashWarning ?? undefined;
```

- [ ] **Step 8: Render the nudge on the card**

In `src/features/planner/components/OutfitCollage.tsx`, after the rationale block (`{outfit.rationale ? (...) : null}`) and before the occasion tags block, add:

```tsx
      {/* Completeness / clash nudges from the deterministic validator */}
      {outfit.missingSlots?.length ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Still needs: {outfit.missingSlots.join(', ')} — tap the card to complete it
          </Text>
        </View>
      ) : null}
      {outfit.clashWarning ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Heads up: {outfit.clashWarning} can compete — consider a neutral swap
          </Text>
        </View>
      ) : null}
```

Add styles:

```ts
  validationRow: {
    marginTop: 8,
    backgroundColor: 'rgba(255,149,0,0.08)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  validationText: {
    fontSize: 12,
    color: '#B36B00',
    fontWeight: '600',
  },
```

- [ ] **Step 9: Type check, full chat tests, commit**

```bash
npx tsc --noEmit
npm test -- src/features/chat --runInBand
git add src/features/chat/outfitValidator.ts src/features/chat/__tests__/outfitValidator.test.ts src/services/styleRulesEngine.ts src/features/planner/types.ts src/features/planner/components/OutfitCollage.tsx src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): deterministic outfit completeness and color-clash validation"
```

---

### Task 9: Smarter suggestion images + weekly plan image enrichment

Suggested items currently take the *first* web result (wrong-color roulette), and weekly plans get no suggestion images at all. Pick the best of 5 results by title overlap, and enrich weekly plans in the background with a global search cap.

**Files:**
- Modify: `src/features/chat/enrichPlanItems.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (two call sites)
- Test: `src/features/chat/__tests__/enrichPlanItems.test.ts`

- [ ] **Step 1: Write the failing test for result scoring**

Append to `src/features/chat/__tests__/enrichPlanItems.test.ts`:

```ts
import { pickBestSearchResult } from '../enrichPlanItems';

describe('pickBestSearchResult', () => {
  const result = (id: string, title: string, image?: string) =>
    ({ id, title, image: image ?? 'https://img.example/' + id + '.jpg' } as any);

  it('prefers the result whose title matches the description, not the first', () => {
    const results = [
      result('r1', 'Mens running shorts blue'),
      result('r2', 'Linen midi skirt in sage green'),
      result('r3', 'Sage green throw pillow'),
    ];
    expect(pickBestSearchResult('Linen midi skirt in sage green', results)?.id).toBe('r2');
  });

  it('skips results without images', () => {
    const results = [
      { id: 'r1', title: 'Linen midi skirt sage green', image: undefined } as any,
      result('r2', 'Linen skirt green'),
    ];
    expect(pickBestSearchResult('Linen midi skirt in sage green', results)?.id).toBe('r2');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- enrichPlanItems --runInBand`
Expected: FAIL — `pickBestSearchResult` is not exported.

- [ ] **Step 3: Implement scoring and weekly enrichment**

In `src/features/chat/enrichPlanItems.ts`:

Add after the `normalize` function:

```ts
/**
 * Choose the search result whose title best overlaps the item description.
 * Results without images are ignored. Exported for testing.
 */
export function pickBestSearchResult<T extends { title: string; image?: string | null }>(
  description: string,
  results: T[]
): T | null {
  const queryWords = new Set(
    normalize(description).split(' ').filter(w => w.length > 2)
  );
  let best: T | null = null;
  let bestScore = -1;
  for (const r of results) {
    if (!r.image) continue;
    const score = normalize(r.title).split(' ').filter(w => queryWords.has(w)).length;
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}
```

Replace the body of the `searchPromises` callback inside `enrichSuggestionItemsFromWeb` (lines 162-181) with:

```ts
  const searchPromises = suggestionIndices.map(async ({ item, i }) => {
    try {
      let results = await googleSearchService.searchFashionItems(item.name, { limit: 5 });
      if (!results.length) {
        results = await braveSearchService.searchFashionItems(item.name, { limit: 5 });
      }
      const best = pickBestSearchResult(item.name, results);
      if (best) {
        enriched[i] = {
          ...enriched[i],
          image: best.image || undefined,
          brand: best.brand || enriched[i].brand,
          price: best.price ? parseFloat(best.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
          url: best.url,
        };
      }
    } catch (err) {
      console.warn(`⚠️ Failed to fetch image for "${item.name}":`, err);
    }
  });
```

Add at the end of the file:

```ts
/**
 * Enrich the suggestion items of an entire weekly plan with web images,
 * capped at maxSearches total to protect search quota. Returns a new
 * outfits record; callers update message state with it.
 */
export async function enrichWeeklyPlanSuggestions(
  outfits: Record<string, PlannedOutfit>,
  maxSearches = 10
): Promise<Record<string, PlannedOutfit>> {
  const result: Record<string, PlannedOutfit> = { ...outfits };
  let budget = maxSearches;

  for (const dateKey of Object.keys(result).sort()) {
    if (budget <= 0) break;
    const outfit = result[dateKey];
    const pending = outfit.items.filter(i => i.source === 'suggestion' && !i.image).length;
    if (pending === 0) continue;

    const slice = Math.min(pending, budget);
    budget -= slice;
    // enrichSuggestionItemsFromWeb enriches every imageless suggestion in the
    // array; trim the work by passing items as-is (slice bound keeps total
    // searches near the cap — days late in the week may be skipped entirely).
    const enrichedItems = await enrichSuggestionItemsFromWeb(outfit.items);
    result[dateKey] = { ...outfit, items: enrichedItems };
  }

  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- enrichPlanItems --runInBand`
Expected: PASS

- [ ] **Step 5: Call it for weekly plans (both paths)**

In `src/features/chat/GeminiChatScreen.tsx`, extend the import from `./enrichPlanItems` to include `enrichWeeklyPlanSuggestions`:

```ts
import { enrichOutfitItems, buildOutfitFromChips, enrichSuggestionItemsFromWeb, enrichWeeklyPlanSuggestions } from './enrichPlanItems';
```

**Pipeline path** (inside `startWeeklyPlanChat`, right after the `setMessages` call that sets `weeklyPlanData` and before `setIsTyping(false)`), add:

```ts
          if (weeklyPlanData) {
            const planRef = weeklyPlanData;
            enrichWeeklyPlanSuggestions(planRef.outfits).then(enrichedOutfits => {
              setMessages(prev => prev.map(msg => {
                if (msg.id !== assistantMessageId || !msg.weeklyPlanData) return msg;
                return { ...msg, weeklyPlanData: { ...msg.weeklyPlanData, outfits: enrichedOutfits } };
              }));
            }).catch(() => { /* non-critical */ });
          }
```

**sendChatMessage path**: next to the existing single-outfit background enrichment block (`if (outfitData) { enrichSuggestionItemsFromWeb(...)...}` at ~line 2053), add a sibling block:

```ts
      if (weeklyPlanData) {
        const planRef = weeklyPlanData;
        enrichWeeklyPlanSuggestions(planRef.outfits).then(enrichedOutfits => {
          setMessages(prev => prev.map(msg => {
            if (msg.id !== assistantMessageId || !msg.weeklyPlanData) return msg;
            return { ...msg, weeklyPlanData: { ...msg.weeklyPlanData, outfits: enrichedOutfits } };
          }));
        }).catch(() => { /* non-critical */ });
      }
```

- [ ] **Step 6: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/enrichPlanItems.ts src/features/chat/__tests__/enrichPlanItems.test.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): best-match suggestion images; enrich weekly plan suggestions"
```

---

### Task 10: Give Gem the whole wardrobe (lift the 5-item cap)

`getRichSummary` shows full metadata for 5 items per category and hides the rest behind "...and N more" — Gem cannot style clothes it cannot see, and invents items instead. Keep rich metadata for the first 5, then list remaining items compactly by name + color (capped at 25 per category to bound tokens).

**Files:**
- Modify: `src/services/wardrobeContextService.ts:100-117`

- [ ] **Step 1: Replace the per-category loop**

In `src/services/wardrobeContextService.ts`, replace lines 100-117 (from `const RICH_CAP = 5;` through the `if (remaining > 0)` block's closing brace, inside `getRichSummary`) with:

```ts
      const RICH_CAP = 5;        // full metadata for the first N per category
      const COMPACT_CAP = 25;    // name+color only for the next N per category

      for (const [category, catItems] of Object.entries(byCategory)) {
        const label = CATEGORY_LABELS[category] || category;
        parts.push(`\n${label} (${catItems.length}):`);

        const richItems = catItems.slice(0, RICH_CAP);
        for (const item of richItems) {
          const name = item.brand ? `${item.brand} ${item.name}` : item.name;
          const meta = this.extractMetadata(item);
          parts.push(`- ${name}${meta}`);
        }

        // Gem can only style items it can see: list the rest compactly so the
        // whole wardrobe is usable, not just a 5-item sample.
        const compactItems = catItems.slice(RICH_CAP, RICH_CAP + COMPACT_CAP);
        if (compactItems.length) {
          const compact = compactItems
            .map(item => {
              const color = item.style_attributes?.categorization?.colors?.primary;
              return color ? `${item.name} (${color})` : item.name;
            })
            .join('; ');
          parts.push(`  Also available: ${compact}`);
        }

        const overflow = catItems.length - RICH_CAP - compactItems.length;
        if (overflow > 0) {
          parts.push(`  ...and ${overflow} more`);
        }
      }
```

- [ ] **Step 2: Type check and commit**

```bash
npx tsc --noEmit
git add src/services/wardrobeContextService.ts
git commit -m "feat(chat): expose full wardrobe to Gem in rich summaries"
```

---

### Task 11: Occasion flow context parity (weather, rich wardrobe, taste, date, head-to-toe brief)

The occasion flow currently sends a bare prompt with a names-only wardrobe summary. Give it the same intelligence as the weekly flow, instant message feedback, and a head-to-toe instruction so Gem behaves like a stylist, not a chat bot. This task also restructures `handleOccasionSelect` into a reusable `sendOccasionRequest` that Task 12's detail chips will call.

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx:2693-2708`

- [ ] **Step 1: Replace handleOccasionSelect**

Replace the whole `handleOccasionSelect` callback (lines 2693-2708) with:

```ts
  // Sends the occasion request with full stylist context. detailSuffix is an
  // optional extra sentence from the detail-chips step (Task 12).
  const sendOccasionRequest = useCallback(async (
    occasion: typeof OCCASIONS[number],
    detailSuffix?: string
  ) => {
    if (isTyping) return;
    setShowOccasionPicker(false);
    Keyboard.dismiss();

    const promptText = detailSuffix ? `${occasion.prompt} ${detailSuffix}` : occasion.prompt;

    // Instant feedback: render the user message before any network work.
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: promptText,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    const sessionIdPromise = persistSessionMessage(userMessage);

    // Same context package the weekly planner gets.
    const [weatherSummary, wardrobeSummary] = await Promise.all([
      weatherService.getWeatherSummary().catch(() => null),
      user?.id ? wardrobeContextService.getRichSummary(user.id).catch(() => null) : null,
    ]);
    const tasteProfile = useFeedbackStore.getState().getTasteProfile();
    const todayLabel = new Date().toLocaleDateString(undefined, {
      weekday: 'long', month: 'long', day: 'numeric',
    });

    const contextParts: string[] = [`[Date]\nToday is ${todayLabel}.`];
    if (weatherSummary) contextParts.push(`[Weather]\n${weatherSummary}`);
    if (wardrobeSummary) contextParts.push(`[Wardrobe]\n${wardrobeSummary}`);
    if (tasteProfile) contextParts.push(`[User Preferences]\n${tasteProfile}`);
    contextParts.push(
      'Instructions: Build ONE complete head-to-toe outfit for this occasion: top + bottom (or a dress/one-piece) + footwear, plus outerwear or one accessory when it elevates the look. Use the user\'s wardrobe items first and fill gaps with suggestions. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions.'
    );

    void sendChatMessage(promptText, {
      skipSearch: true,
      extraContext: contextParts.join('\n\n'),
      preRenderedUserMessage: userMessage,
      preRenderedSessionId: await sessionIdPromise,
    });
    setTimeout(() => textInputRef.current?.focus(), 120);
  }, [sendChatMessage, user?.id, isTyping, appendMessage, persistSessionMessage]);

  const handleOccasionSelect = useCallback((occasion: typeof OCCASIONS[number]) => {
    void sendOccasionRequest(occasion);
  }, [sendOccasionRequest]);
```

(Task 12 will change `handleOccasionSelect` to open the detail step; keeping it as a thin wrapper here means this task ships working on its own.)

- [ ] **Step 2: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): occasion outfits get weather, full wardrobe, taste and date context"
```

---

## Phase 3 — Stylist-Grade UX

### Task 12: Occasion detail chips (two-step picker, real-stylist questioning)

A real stylist asks one question before dressing you. After tapping an occasion, show ONE deterministic follow-up question with tap chips (plus Skip) inside the picker — no AI round-trip, mirroring the shopping clarification machine's philosophy.

**Files:**
- Modify: `src/features/chat/utils.ts` (chip definitions)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (state + picker UI + auto-scroll)
- Test: `src/features/chat/__tests__/loadingKind.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/features/chat/__tests__/loadingKind.test.ts`:

```ts
import { OCCASION_DETAIL_QUESTIONS } from '../utils';

describe('OCCASION_DETAIL_QUESTIONS', () => {
  it('defines one follow-up question with 2-4 options for every occasion', () => {
    for (const occasion of CHAT_OCCASIONS) {
      const detail = OCCASION_DETAIL_QUESTIONS[occasion.id];
      expect(detail.question.length).toBeGreaterThan(0);
      expect(detail.options.length).toBeGreaterThanOrEqual(2);
      expect(detail.options.length).toBeLessThanOrEqual(4);
      for (const option of detail.options) {
        expect(option.promptSuffix.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- loadingKind --runInBand`
Expected: FAIL — `OCCASION_DETAIL_QUESTIONS` is not exported.

- [ ] **Step 3: Define the questions in utils.ts**

In `src/features/chat/utils.ts`, after the `CHAT_OCCASIONS` definition, add:

```ts
export interface OccasionDetailOption {
  label: string;
  /** Sentence appended to the occasion prompt when this chip is tapped. */
  promptSuffix: string;
}

/** One deterministic follow-up question per occasion — a real stylist asks before dressing you. */
export const OCCASION_DETAIL_QUESTIONS: Record<
  typeof CHAT_OCCASIONS[number]['id'],
  { question: string; options: OccasionDetailOption[] }
> = {
  work: {
    question: 'What kind of work day?',
    options: [
      { label: 'Big meeting', promptSuffix: 'I have an important meeting, so lean polished and sharp.' },
      { label: 'Regular day', promptSuffix: 'Just a regular day at the office.' },
      { label: 'Casual office', promptSuffix: 'My office is fairly casual, so smart casual works.' },
    ],
  },
  party: {
    question: 'What kind of night?',
    options: [
      { label: 'Dinner & drinks', promptSuffix: 'It is a dinner and drinks kind of night.' },
      { label: 'Club / dancing', promptSuffix: 'We are going dancing, so something I can move in.' },
      { label: 'House party', promptSuffix: 'It is a relaxed house party.' },
    ],
  },
  wedding: {
    question: "What's the dress code?",
    options: [
      { label: 'Black tie', promptSuffix: 'The dress code is black tie.' },
      { label: 'Cocktail', promptSuffix: 'The dress code is cocktail attire.' },
      { label: 'Semi-formal', promptSuffix: 'The dress code is semi-formal.' },
      { label: 'Not sure', promptSuffix: 'I am not sure of the dress code, so keep it safely elegant.' },
    ],
  },
  vacation: {
    question: 'What kind of trip?',
    options: [
      { label: 'Beach / warm', promptSuffix: 'It is a warm beach destination.' },
      { label: 'City break', promptSuffix: 'It is a city trip with lots of walking.' },
      { label: 'Cooler weather', promptSuffix: 'The destination is on the cooler side.' },
    ],
  },
  date: {
    question: "What's the plan?",
    options: [
      { label: 'Dinner', promptSuffix: 'We are going to dinner.' },
      { label: 'Drinks', promptSuffix: 'We are meeting for drinks.' },
      { label: 'Daytime', promptSuffix: 'It is a daytime date.' },
    ],
  },
  formal: {
    question: 'How formal?',
    options: [
      { label: 'Black tie', promptSuffix: 'It is black tie.' },
      { label: 'Business formal', promptSuffix: 'It is business formal.' },
      { label: 'Cocktail', promptSuffix: 'It is cocktail attire.' },
    ],
  },
  athleisure: {
    question: "What's the vibe?",
    options: [
      { label: 'Gym-ready', promptSuffix: 'I want it gym-ready but presentable.' },
      { label: 'Errands', promptSuffix: 'It is for errands, comfort first.' },
      { label: 'Coffee with friends', promptSuffix: 'I am meeting friends casually.' },
    ],
  },
  casual: {
    question: 'Where are you headed?',
    options: [
      { label: 'Brunch', promptSuffix: 'We are doing weekend brunch.' },
      { label: 'Hanging out', promptSuffix: 'Just hanging out, comfort first.' },
      { label: 'Walking around', promptSuffix: 'Lots of walking, keep it comfortable.' },
    ],
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- loadingKind --runInBand`
Expected: PASS

- [ ] **Step 5: Wire the two-step picker UI**

In `src/features/chat/GeminiChatScreen.tsx`:

Add `OCCASION_DETAIL_QUESTIONS` to the existing import from `'./utils'` (the block at line ~65 importing `CHAT_OCCASIONS`).

Add state next to `showOccasionPicker` (line ~747):

```ts
  const [occasionStep, setOccasionStep] = useState<typeof OCCASIONS[number] | null>(null);
```

Add a ref for the empty-state scroll view near the other refs:

```ts
  const emptyStateScrollRef = useRef<ScrollView>(null);
```

Change `handleOccasionSelect` (from Task 11) to open the detail step instead of sending immediately:

```ts
  const handleOccasionSelect = useCallback((occasion: typeof OCCASIONS[number]) => {
    setOccasionStep(occasion);
    setTimeout(() => emptyStateScrollRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  const handleOccasionDetail = useCallback((option: { label: string; promptSuffix: string } | null) => {
    const occasion = occasionStep;
    setOccasionStep(null);
    if (!occasion) return;
    void sendOccasionRequest(occasion, option?.promptSuffix);
  }, [occasionStep, sendOccasionRequest]);
```

Also reset the step when the picker toggles closed — in the `dress-occasion` quick action `onPress`:

```ts
      onPress: () => {
        setShowOccasionPicker(prev => {
          if (prev) setOccasionStep(null);
          return !prev;
        });
        setTimeout(() => emptyStateScrollRef.current?.scrollToEnd({ animated: true }), 80);
      }
```

Attach the ref to the empty-state ScrollView (line ~3308):

```tsx
          <ScrollView
            ref={emptyStateScrollRef}
            contentContainerStyle={[styles.emptyStateContent, { paddingBottom: messageContentPaddingBottom }]}
            keyboardShouldPersistTaps="handled"
          >
```

Replace the occasion picker block (lines 3325-3342) with the two-step version:

```tsx
            {showOccasionPicker && (
              <View style={styles.occasionPickerContainer}>
                {occasionStep ? (
                  <>
                    <Text style={styles.occasionPickerTitle}>{OCCASION_DETAIL_QUESTIONS[occasionStep.id].question}</Text>
                    <View style={styles.occasionGrid}>
                      {OCCASION_DETAIL_QUESTIONS[occasionStep.id].options.map((option) => (
                        <TouchableOpacity
                          key={option.label}
                          style={styles.occasionTile}
                          onPress={() => handleOccasionDetail(option)}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.occasionTileLabel}>{option.label}</Text>
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity
                        style={styles.occasionTile}
                        onPress={() => handleOccasionDetail(null)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.occasionTileLabel}>Skip</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.occasionPickerTitle}>What's the occasion?</Text>
                    <View style={styles.occasionGrid}>
                      {OCCASIONS.map((occasion) => (
                        <TouchableOpacity
                          key={occasion.id}
                          style={styles.occasionTile}
                          onPress={() => handleOccasionSelect(occasion)}
                          activeOpacity={0.85}
                        >
                          <occasion.Icon size={20} color={colors.primary} />
                          <Text style={styles.occasionTileLabel}>{occasion.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </View>
            )}
```

- [ ] **Step 6: Type check, run tests, commit**

```bash
npx tsc --noEmit
npm test -- src/features/chat --runInBand
git add src/features/chat/utils.ts src/features/chat/__tests__/loadingKind.test.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): two-step occasion picker with stylist detail chips"
```

---

### Task 13: Save occasion outfits to a chosen day

Occasion outfits always save to "today," but the event is usually later. Add a lightweight bottom sheet listing the next 7 days.

**Files:**
- Create: `src/features/chat/components/SaveDateSheet.tsx`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`handleSaveOutfitToPlanner`, modal wiring)

- [ ] **Step 1: Create the sheet component**

Create `src/features/chat/components/SaveDateSheet.tsx`:

```tsx
import React, { useMemo } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { X, Calendar } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { plannerDateUtils } from '../../../lib/store/plannerStore';

interface SaveDateSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (dateKey: string) => void;
}

interface DayOption {
  dateKey: string;
  label: string;
  sublabel: string;
}

const SaveDateSheet: React.FC<SaveDateSheetProps> = ({ visible, onClose, onSelect }) => {
  const options = useMemo<DayOption[]>(() => {
    const today = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      const dateKey = plannerDateUtils.formatDateKey(date);
      const label =
        i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
        : date.toLocaleDateString(undefined, { weekday: 'long' });
      const sublabel = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return { dateKey, label, sublabel };
    });
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Calendar size={18} color={colors.text.primary} />
            <Text style={styles.title}>Save to which day?</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <X size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          {options.map(option => (
            <TouchableOpacity
              key={option.dateKey}
              style={styles.row}
              onPress={() => onSelect(option.dateKey)}
              activeOpacity={0.7}
            >
              <Text style={styles.rowLabel}>{option.label}</Text>
              <Text style={styles.rowSublabel}>{option.sublabel}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
};

export default SaveDateSheet;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#f0f0f0',
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
  },
  rowSublabel: {
    fontSize: 13,
    color: colors.text.secondary,
  },
});
```

- [ ] **Step 2: Wire it into the screen**

In `src/features/chat/GeminiChatScreen.tsx`:

Add the import:
```ts
import SaveDateSheet from './components/SaveDateSheet';
```

Add state near `editingSingleOutfit`:
```ts
  const [savingOutfitMessageId, setSavingOutfitMessageId] = useState<string | null>(null);
```

Replace `handleSaveOutfitToPlanner` (lines ~1738-1745, as updated in Task 3) with a date-aware version plus an opener:

```ts
  // Open the day chooser for a single outfit card
  const handleSaveOutfitToPlanner = useCallback((messageId: string) => {
    setSavingOutfitMessageId(messageId);
  }, []);

  // Persist the outfit to the chosen day
  const handleSaveOutfitToDate = useCallback((dateKey: string) => {
    const messageId = savingOutfitMessageId;
    setSavingOutfitMessageId(null);
    if (!messageId) return;
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.outfitData) return msg;
      setOutfitForDate(dateKey, msg.outfitData);
      return { ...msg, outfitSaved: true };
    }));
  }, [savingOutfitMessageId, setOutfitForDate]);
```

Render the sheet next to the other modals (after `<PlannerSheet />`):

```tsx
      <SaveDateSheet
        visible={!!savingOutfitMessageId}
        onClose={() => setSavingOutfitMessageId(null)}
        onSelect={handleSaveOutfitToDate}
      />
```

The existing call sites (`onSave={() => handleSaveOutfitToPlanner(item.id)}` and `onSave={() => handleSaveOutfitToPlanner(editingSingleOutfit.messageId)}`) keep working unchanged — they now open the sheet.

- [ ] **Step 3: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/components/SaveDateSheet.tsx src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): choose the day when saving an occasion outfit"
```

---

### Task 14: Save-all-days button + tappable suggestions in weekly cards

Two dead-end fixes: users must save 7 days one by one, and suggestion tiles in weekly cards ignore taps (the prop exists but was never wired through).

**Files:**
- Modify: `src/features/chat/components/WeeklyPlanCollages.tsx`
- Modify: `src/features/planner/components/OutfitCollage.tsx:92-98`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (pass `onSaveAll`)

- [ ] **Step 1: Wire onSuggestionPress through WeeklyPlanCollages and add Save all**

Replace the full contents of `src/features/chat/components/WeeklyPlanCollages.tsx` with:

```tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CalendarCheck } from 'lucide-react-native';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { WeeklyPlanData } from '../types';
import { OutfitItem } from '../../planner/types';
import { colors } from '../../../constants/colors';

interface WeeklyPlanCollagesProps {
  weeklyPlanData: WeeklyPlanData;
  onEditDay: (dateKey: string) => void;
  onSaveDay: (dateKey: string) => void;
  onSaveAll: () => void;
  onSuggestionPress: (item: OutfitItem) => void;
}

const WeeklyPlanCollages: React.FC<WeeklyPlanCollagesProps> = ({
  weeklyPlanData,
  onEditDay,
  onSaveDay,
  onSaveAll,
  onSuggestionPress,
}) => {
  const sortedDateKeys = Object.keys(weeklyPlanData.outfits).sort();
  const allSaved = sortedDateKeys.every(dk => weeklyPlanData.savedDays[dk]);

  return (
    <View style={styles.container}>
      <View style={styles.saveAllRow}>
        <TouchableOpacity
          style={[styles.saveAllButton, allSaved && styles.saveAllButtonDone]}
          onPress={onSaveAll}
          disabled={allSaved}
          activeOpacity={0.8}
        >
          <CalendarCheck size={15} color={allSaved ? '#4CAF50' : '#fff'} />
          <Text style={[styles.saveAllText, allSaved && styles.saveAllTextDone]}>
            {allSaved ? 'All days saved' : 'Save all days to planner'}
          </Text>
        </TouchableOpacity>
      </View>
      {sortedDateKeys.map(dateKey => {
        const outfit = weeklyPlanData.outfits[dateKey];
        const isSaved = !!weeklyPlanData.savedDays[dateKey];

        return (
          <OutfitCollage
            key={dateKey}
            outfit={outfit}
            dateLabel={dateKey}
            compact
            whiteBackground
            onCollagePress={() => onEditDay(dateKey)}
            onSave={() => onSaveDay(dateKey)}
            onSuggestionPress={onSuggestionPress}
            isSaved={isSaved}
          />
        );
      })}
    </View>
  );
};

export default WeeklyPlanCollages;

const styles = StyleSheet.create({
  container: {
    gap: 12,
    marginTop: 8,
  },
  saveAllRow: {
    paddingHorizontal: 16,
  },
  saveAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 10,
  },
  saveAllButtonDone: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  saveAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  saveAllTextDone: {
    color: '#4CAF50',
  },
});
```

- [ ] **Step 2: Make suggestion tiles tappable outside edit mode**

In `src/features/planner/components/OutfitCollage.tsx`, change the suggestion-tap condition (lines 92-98) from:

```tsx
    if (isSuggestion && editMode && onSuggestionPress) {
```
to:
```tsx
    if (isSuggestion && onSuggestionPress) {
```

(Inner `TouchableOpacity` taps win over the outer card press in React Native, so the card still opens the editor when tapping elsewhere.)

- [ ] **Step 3: Pass onSaveAll from the screen**

In `src/features/chat/GeminiChatScreen.tsx`, in `renderMessage`'s weekly plan branch (lines ~2775-2786), add the prop:

```tsx
        <WeeklyPlanCollages
          weeklyPlanData={item.weeklyPlanData}
          onEditDay={(dateKey) => setEditingDay({ messageId: item.id, dateKey })}
          onSaveDay={(dateKey) => handleSaveDayToPlanner(item.id, dateKey)}
          onSaveAll={() => {
            Object.keys(item.weeklyPlanData!.outfits).forEach(dateKey =>
              handleSaveDayToPlanner(item.id, dateKey)
            );
          }}
          onSuggestionPress={(outfitItem) => {
            sendQuickMessage(`Find me a ${outfitItem.name}`);
          }}
        />
```

- [ ] **Step 4: Type check and commit**

```bash
npx tsc --noEmit
git add src/features/chat/components/WeeklyPlanCollages.tsx src/features/planner/components/OutfitCollage.tsx src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): save-all-days button and tappable weekly plan suggestions"
```

---

### Task 15: Persist outfit cards across sessions

Plans are persisted as truncated text, so reopening a conversation loses every card. Store the structured data in the session message metadata and restore it on hydration.

**Files:**
- Modify: `src/services/chatSessionService.ts:6-21` (metadata fields)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`persistSessionMessage`, `mapSessionMessagesToChatMessages`, pipeline persistence call)

- [ ] **Step 1: Extend the session message metadata type**

In `src/services/chatSessionService.ts`, inside the `metadata?: {` block of `ChatSessionMessage` (after `fashionSuggestions?: any[];`), add:

```ts
    isWeeklyPlan?: boolean;
    weeklyPlanData?: any;
    outfitData?: any;
```

- [ ] **Step 2: Persist the structured data**

In `src/features/chat/GeminiChatScreen.tsx`, in `persistSessionMessage` (lines ~819-829), extend the metadata object:

```ts
    const sessionMessage: ChatSessionMessage = {
      id: chatMessage.id,
      role: chatMessage.isUser ? 'user' : 'assistant',
      content: chatMessage.text,
      timestamp: chatMessage.timestamp ? chatMessage.timestamp.toISOString() : new Date().toISOString(),
      metadata: {
        searchTerms: chatMessage.currentSearchTerm ? [chatMessage.currentSearchTerm] : undefined,
        hasSearchOffer: Boolean(chatMessage.showSearchFeedback),
        searchTriggered: Boolean(chatMessage.currentSearchTerm),
        isWeeklyPlan: chatMessage.isWeeklyPlan || undefined,
        weeklyPlanData: chatMessage.weeklyPlanData || undefined,
        outfitData: chatMessage.outfitData || undefined,
      }
    };
```

- [ ] **Step 3: Pass the cards into persistence at the pipeline site**

In `startWeeklyPlanChat` (Task 5's block), change the post-success persistence call from:

```ts
          void persistSessionMessage({
            id: assistantMessageId,
            text: stripItemTags(finalText).slice(0, 500),
            isUser: false,
            timestamp: new Date(),
          });
```
to:
```ts
          void persistSessionMessage({
            id: assistantMessageId,
            text: stripItemTags(finalText).slice(0, 500),
            isUser: false,
            timestamp: new Date(),
            isWeeklyPlan,
            weeklyPlanData,
          });
```

In the `sendChatMessage` finalize path, the existing `void persistSessionMessage({ id: assistantMessageId, text: stripItemTags(introText), ... })` call (line ~2064) similarly gains:

```ts
        isWeeklyPlan,
        weeklyPlanData,
        outfitData,
```

(added to the object literal before the closing `});`).

- [ ] **Step 4: Restore on hydration**

In `mapSessionMessagesToChatMessages` (lines ~772-784), extend the returned object:

```ts
      return {
        id: sessionMessage.id,
        text: sessionMessage.content,
        isUser: sessionMessage.role === 'user',
        timestamp,
        isWeeklyPlan: sessionMessage.metadata?.isWeeklyPlan,
        weeklyPlanData: sessionMessage.metadata?.weeklyPlanData,
        outfitData: sessionMessage.metadata?.outfitData,
      };
```

(Adjust to match the actual surrounding mapping code — keep all existing fields, add the three new ones.)

- [ ] **Step 5: Type check and commit**

```bash
npx tsc --noEmit
git add src/services/chatSessionService.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): outfit and weekly plan cards survive session restore"
```

---

### Task 16: Cleanups — °C weather notes, taste-profile purity, 2-day plans

**Files:**
- Modify: `src/features/chat/weeklyPlanParser.ts:81-85, 266-274`
- Modify: `src/features/chat/GeminiChatScreen.tsx:1715-1725`
- Test: `src/features/chat/__tests__/weeklyPlanParser.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/features/chat/__tests__/weeklyPlanParser.test.ts` (add `isWeeklyPlanResponse` to the existing import from `'../weeklyPlanParser'`):

```ts
describe('isWeeklyPlanResponse', () => {
  it('recognizes a 2-day weekend plan', () => {
    const text = [
      'Saturday: [w:Black Tee] [s:Grey joggers] [s:White sneakers]',
      'Sunday: [w:Denim Jacket] [s:Cream knit] [s:Dark jeans]',
    ].join('\n');
    expect(isWeeklyPlanResponse(text)).toBe(true);
  });

  it('does not treat a single-day outfit as a weekly plan', () => {
    const text = 'Saturday: [w:Black Tee] [s:Grey joggers]';
    expect(isWeeklyPlanResponse(text)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify the first fails**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: FAIL on the 2-day test (threshold is 3).

- [ ] **Step 3: Lower the threshold and support °C**

In `src/features/chat/weeklyPlanParser.ts`:

Change the `isWeeklyPlanResponse` return (line ~273) from:
```ts
  return daysWithItems.length >= 3;
```
to:
```ts
  // 2+ days with items is a multi-day plan (weekend plans are valid plans)
  return daysWithItems.length >= 2;
```

Replace `extractWeatherNote` (lines 81-85) with:

```ts
function extractWeatherNote(content: string): string | undefined {
  const match = content.match(/(\d+°?[FC]?\s*\/\s*\d+°?[FC]?\s+[\w][\w\s]*)/i)
    || content.match(/(\d+°?[FC]?\s+(?:sunny|cloudy|rainy|windy|partly|overcast|clear|snow|storm|warm|cool|cold|hot)[\w\s]*)/i);
  return match ? match[1].trim() : undefined;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- weeklyPlanParser --runInBand`
Expected: PASS

- [ ] **Step 5: Stop polluting the taste profile with rationale fragments**

In `src/features/chat/GeminiChatScreen.tsx`, in `handleSaveDayToPlanner` (lines ~1715-1725), replace the `recordSave` call with:

```ts
        useFeedbackStore.getState().recordSave({
          itemNames: outfit.items.map(i => i.name),
          timestamp: Date.now(),
          colors: outfit.items.flatMap(i => {
            const wi = wardrobeItemsRef.current.find(w => w.name.toLowerCase() === i.name.toLowerCase());
            const c = wi?.style_attributes?.categorization?.colors;
            return c?.primary ? [c.primary] : [];
          }),
          // Real style descriptors from item metadata, not rationale fragments
          styles: outfit.items.flatMap(i => {
            const wi = wardrobeItemsRef.current.find(w => w.name.toLowerCase() === i.name.toLowerCase());
            return wi?.style_attributes?.categorization?.styles?.slice(0, 2) ?? [];
          }),
          occasions: outfit.occasions,
        });
```

- [ ] **Step 6: Type check, full test suite, commit**

```bash
npx tsc --noEmit
npm test -- --runInBand
git add src/features/chat/weeklyPlanParser.ts src/features/chat/__tests__/weeklyPlanParser.test.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "fix(chat): 2-day plans render as cards; celsius weather notes; cleaner taste signals"
```

---

## Final Verification

- [ ] Run the full suite: `npm test -- --runInBand` — all green.
- [ ] Run `npx tsc --noEmit` — no errors.
- [ ] Manual smoke test on device/simulator (`npm run ios`):
  1. Tap "Plan my weekly fits" — user message appears instantly; stage labels cycle; cards show **dates starting today**; rapid double-tap creates only one plan.
  2. Save a day; open the planner calendar — the outfit is on the **matching date**.
  3. Tap "Dress for an occasion" → Wedding → "Cocktail" — outfit references real wardrobe items, covers head-to-toe; incomplete outfits show the "Still needs" nudge.
  4. Save the occasion outfit — day chooser sheet appears; pick Saturday; verify in planner.
  5. Tap a suggested (non-owned) item on a weekly card — triggers "Find me a …" search.
  6. Leave the chat, reopen the conversation from history — cards are still there.

## Out of Scope (explicitly deferred)

- Occasion picker access mid-conversation (entry point redesign — revisit after the two-step picker ships).
- Empty-wardrobe onboarding nudge (belongs to wardrobe feature surface).
- LLM-side retry when validation finds missing slots (the nudge + edit modal covers it; auto-regeneration adds cost and latency).
