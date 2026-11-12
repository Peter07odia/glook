# Gem Phase 5: Chat Controls and Feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The chat screen gains the controls people expect from ChatGPT and Claude (stop, copy, regenerate, edit, markdown, scroll control) and collects outfit feedback that improves later recommendations.

**Architecture:** Decision logic lives in small pure modules under `src/features/chat/controls/` with unit tests; `GeminiChatScreen.tsx` only wires them. New visual pieces are separate components under `src/features/chat/components/`. All new behaviour applies to the Phase 4 agent path; the legacy path keeps working unchanged.

**Tech Stack:** React Native 0.81, Expo SDK 54, Zustand, Jest. New dependencies: `expo-clipboard` (native module), one markdown renderer chosen in Task 2.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (section "UI changes: Chat")

**Depends on:** Phase 4 (`useGemAgentTurn`, `modelContext`, `quickPrompts` mapping).

## Global Constraints

- Tests: `CI=true npx jest <path> --runInBand --forceExit`.
- Branch: `feat/gem-phase5-chat-ui`. Stage only files named in a task.
- React Native APIs only. Install Expo packages with `npx expo install` so versions match SDK 54.
- `expo-clipboard` is a native module: features using it need a new dev or store build and do not work in an older binary. Guard the import so an older binary hides Copy and does not crash.
- `GeminiChatScreen.tsx` is 4,966 lines. Add wiring only; put logic and new JSX in the new files named here.
- Every new touch target is at least 44 by 44 points and has an `accessibilityLabel`.
- User-facing copy, exactly: actions `Copy`, `Try again`, `Edit`; jump button `Jump to latest`; feedback reasons `Too formal`, `Too casual`, `Not my style`, `Wrong for the weather`, `Don't like a piece`; feedback thanks `Thanks, I'll adjust.`; reply button `Ask about this look`; reply chip `Asking about: {title}`.

## Review Focus

- Regenerate or edit while a reply is streaming: the running turn is stopped first, and no duplicate reply appears.
- Edit and resend on a restored session: the removed messages are also removed from the saved session, so they do not return after an app restart.
- Markdown containing unbalanced `**` or a half-streamed list during streaming: renders as text without flicker or a crash.
- The user scrolls up during a long reply: the view stays where they put it until they tap `Jump to latest` or send a message.
- Thumbs down with `Don't like a piece` on an outfit that has only suggested (not owned) items: opens the edit modal and still records the feedback.

---

### Task 1: Stop button

**Files:**
- Create: `src/features/chat/controls/sendButtonState.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (send button near line 4033)
- Test: `src/features/chat/controls/__tests__/sendButtonState.test.ts`

**Interfaces:**
- Consumes: `agent.isRunning`, `agent.stop()` from `useGemAgentTurn` (Phase 4).
- Produces: `sendButtonState(input: { hasText: boolean; agentRunning: boolean; legacyTyping: boolean; analyzingImage: boolean }): { mode: 'send' | 'stop'; disabled: boolean }`

- [ ] **Step 1: Write the failing tests.** Agent running gives `{ mode: 'stop', disabled: false }` regardless of text; legacy typing gives `{ mode: 'send', disabled: true }`; idle with text gives send enabled; idle without text gives send disabled; analyzing image gives send disabled.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement and wire.** In stop mode the button shows the `Square` icon, label `Stop Gem`, and calls `agent.stop()`. The partial reply stays in the transcript and is persisted as it stands.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 2: Markdown rendering

**Files:**
- Create: `src/features/chat/components/GemMarkdown.tsx`
- Create: `src/features/chat/controls/markdownSafe.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (the two assistant `RichMessageText` call sites near lines 3536 and 3636)
- Test: `src/features/chat/controls/__tests__/markdownSafe.test.ts`

**Interfaces:**
- Produces:
  - `closeOpenMarkdown(text: string): string` balances a trailing unclosed `**`, `*`, `_` or backtick so a half-streamed message renders cleanly, and leaves balanced text untouched.
  - `shouldRenderMarkdown(message: { isUser: boolean; text: string }): boolean` true for assistant messages with no `[w:` or `[s:` tags.
  - `<GemMarkdown text={string} />` rendering bold, italic, ordered and unordered lists, headings (as bold lines), links and inline code with the existing `aiText` typography (15pt, line height 22).

- [ ] **Step 1: Choose the renderer.** Check current maintenance and React Native 0.81 compatibility of `react-native-markdown-display` and `@ronradtke/react-native-markdown-display` on npm. Pick the one with a release in the last 12 months that is pure JavaScript (no native code). Record the choice and version in the commit message. If neither qualifies, implement `GemMarkdown` as a small renderer for the six constructs above and note that.
- [ ] **Step 2: Write the failing tests.**

```ts
expect(closeOpenMarkdown('This **works')).toBe('This **works**');
expect(closeOpenMarkdown('Fine **already** closed')).toBe('Fine **already** closed');
expect(closeOpenMarkdown('a `code')).toBe('a `code`');
expect(closeOpenMarkdown('1. First\n2. Sec')).toBe('1. First\n2. Sec');
expect(shouldRenderMarkdown({ isUser: false, text: 'Try **navy**' })).toBe(true);
expect(shouldRenderMarkdown({ isUser: false, text: '1. [w:Navy blazer]' })).toBe(false);
expect(shouldRenderMarkdown({ isUser: true, text: '**hi**' })).toBe(false);
```

- [ ] **Step 3: Run and confirm failure.**
- [ ] **Step 4: Implement** and switch the two call sites: `shouldRenderMarkdown` chooses `GemMarkdown` (with `closeOpenMarkdown` applied) or the existing `RichMessageText`.
- [ ] **Step 5: Run and confirm pass.** Also update the Phase 4 prompt test if it asserted "no markdown".
- [ ] **Step 6: Commit.**

### Task 3: Scroll control

**Files:**
- Create: `src/features/chat/controls/useStickToBottom.ts`
- Create: `src/features/chat/components/JumpToLatestButton.tsx`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`scrollToBottom` near line 869, the `FlatList` near line 3965, the stream callback near line 2044)
- Test: `src/features/chat/controls/__tests__/stickToBottom.test.ts`

**Interfaces:**
- Produces:
  - `isNearBottom(metrics: { contentHeight: number; layoutHeight: number; offsetY: number }, threshold?: number): boolean` (default threshold 80)
  - `useStickToBottom(): { onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; shouldFollow: () => boolean; showJump: boolean; markSent: () => void }`. `markSent` forces following again when the user sends a message.

- [ ] **Step 1: Write the failing tests** for `isNearBottom`: at the bottom true; 79 points above true; 81 above false; content shorter than the layout true.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement and wire.** Pass `onScroll` with `scrollEventThrottle={32}` to the `FlatList`. Streaming updates call `scrollToBottom(false)` only when `shouldFollow()` is true (both the legacy callback at line 2044 and the agent's `onStreamText`). `JumpToLatestButton` (label `Jump to latest`) floats above the input when `showJump` is true and scrolls to the end with animation.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 4: Message actions

**Files:**
- Create: `src/features/chat/controls/messageActions.ts`
- Create: `src/features/chat/components/MessageActionsSheet.tsx`
- Modify: `src/services/chatSessionService.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx`
- Test: `src/features/chat/controls/__tests__/messageActions.test.ts`, extend the chat session service append test file

**Interfaces:**
- Produces:

```ts
export type MessageAction = 'copy' | 'regenerate' | 'edit';
export function actionsFor(messages: ChatMessage[], messageId: string, opts: { agentEnabled: boolean; clipboardAvailable: boolean }): MessageAction[];
export function copyTextFor(message: ChatMessage): string;                           // visible text, item tags stripped
export function truncateForRegenerate(messages: ChatMessage[]): { kept: ChatMessage[]; resendText: string } | null;
export function truncateForEdit(messages: ChatMessage[], messageId: string): { kept: ChatMessage[]; draftText: string } | null;
// chatSessionService
replaceSessionMessages(sessionId: string, messages: ChatSessionMessage[]): Promise<{ success: boolean; error?: string }>;
```

Rules: `copy` on any message with text when the clipboard is available; `regenerate` only on the last assistant message and only when the agent path is enabled; `edit` only on the last user message when the agent path is enabled. `truncateForRegenerate` drops the last assistant message and returns the preceding user message's text, keeping that user message. `truncateForEdit` drops the target user message and everything after it.

- [ ] **Step 1: Install the clipboard module.** `npx expo install expo-clipboard`. Import it through a guarded `require` in `src/features/chat/controls/clipboard.ts` exporting `clipboardAvailable: boolean` and `copyToClipboard(text: string): Promise<void>`.
- [ ] **Step 2: Write the failing tests.** `actionsFor` per the rules, including an older binary (`clipboardAvailable: false`) omitting copy; `copyTextFor` strips `[w:…]` and `[s:…]` wrappers but keeps their names; `truncateForRegenerate` on `[u1, a1, u2, a2]` keeps `[u1, a1, u2]` and returns `u2` text; it returns null when the last message is from the user; `truncateForEdit` on `u2` keeps `[u1, a1]` and returns `u2` text. Service test: `replaceSessionMessages` writes exactly the given array.
- [ ] **Step 3: Run and confirm failure.**
- [ ] **Step 4: Implement the logic, the sheet, and the wiring.** Long-press on a message bubble opens `MessageActionsSheet` with the available actions. `Try again` stops any running turn, applies `truncateForRegenerate`, persists with `replaceSessionMessages`, and calls `agent.send(resendText, { skipUserMessage: true })` (add that option to the Phase 4 hook). `Edit` stops any running turn, applies `truncateForEdit`, persists, and puts `draftText` in the input with focus.
- [ ] **Step 5: Run and confirm pass.**
- [ ] **Step 6: Commit.**

### Task 5: Outfit feedback with reasons

**Files:**
- Modify: `src/lib/store/feedbackStore.ts`
- Create: `src/features/chat/components/OutfitFeedbackRow.tsx`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (single outfit card near line 3308)
- Modify: `src/features/stylist/buildStylistPrefs.ts` (Phase 3)
- Test: `src/lib/store/__tests__/feedbackStore.test.ts`, extend `src/features/stylist/__tests__/buildStylistPrefs.test.ts`

**Interfaces:**
- Produces:

```ts
export type OutfitFeedbackReason = 'too_formal' | 'too_casual' | 'not_my_style' | 'wrong_weather' | 'dislike_piece';
export interface OutfitVerdictEntry { itemIds: string[]; verdict: 'up' | 'down'; reason?: OutfitFeedbackReason; styles?: string[]; timestamp: number }
// store
outfitVerdicts: OutfitVerdictEntry[];                       // last 60 days, max 50
recordOutfitVerdict(entry: OutfitVerdictEntry): void;
getFormalityBias(): -1 | 0 | 1;                             // -1 when too_formal outnumbers too_casual by 2 or more in the last 10 verdicts, +1 for the reverse
```

  `getTasteProfile` appends `Tends to find suggestions too formal` or `…too casual` when the bias is non-zero, and `Has rejected: {styles}` for styles on two or more `not_my_style` verdicts. `StylistPrefs` gains `formalityBias: -1 | 0 | 1`; candidate ranking in the Phase 3 engine adds 6 points to an outfit whose mean formality sits in the lower half of the day's band when the bias is -1, and in the upper half when it is +1. The band itself never changes, so no hard rule is affected.

- [ ] **Step 1: Write the failing tests.** Bias is 0 with fewer than 2 net verdicts; -1 after three `too_formal`; resets to 0 after matching `too_casual`; the taste profile strings appear; entries older than 60 days are pruned; the scoring bonus applies only within the band.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement the store, the scoring bonus, and the row.** `OutfitFeedbackRow` shows thumbs up and down under each outfit card. Thumbs down reveals the five reason chips; choosing one records it and shows `Thanks, I'll adjust.` `Don't like a piece` also opens the existing `OutfitEditModal` for that message. Thumbs up records and shows the thanks line.
- [ ] **Step 4: Pass the taste profile to chat.** In the Phase 4 hook, append `useFeedbackStore.getState().getTasteProfile()` to the system instruction under a `Learned preferences` section.
- [ ] **Step 5: Run and confirm pass.**
- [ ] **Step 6: Commit.**

### Task 6: Follow-up chips lifecycle

**Files:**
- Create: `src/features/chat/controls/followUps.ts`
- Modify: `src/features/chat/GeminiChatScreen.tsx` (quick-prompt row near line 3728)
- Test: `src/features/chat/controls/__tests__/followUps.test.ts`

**Interfaces:**
- Produces: `visibleQuickPrompts(messages: ChatMessage[], messageId: string): string[]` returning the message's prompts only when it is the last message in the transcript, at most 3, each at most 40 characters (longer ones dropped).

- [ ] **Step 1: Write the failing tests.** Last message shows its prompts; an earlier message shows none; four prompts are cut to three; a 60-character prompt is dropped.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement and use it** in the quick-prompt row render.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 7: Reply to an outfit

**Files:**
- Create: `src/features/chat/controls/replyTarget.ts`
- Create: `src/features/chat/components/ReplyTargetChip.tsx`
- Modify: `src/features/chat/agent/useGemAgentTurn.ts`, `src/features/chat/agent/modelContext.ts` (Phase 4)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (outfit card actions and the input area above line 4012)
- Test: `src/features/chat/controls/__tests__/replyTarget.test.ts`

**Interfaces:**
- Produces:
  - `export interface ReplyTarget { messageId: string; title: string; context: string }`
  - `buildReplyTarget(message: ChatMessage): ReplyTarget | null` (null unless the message has an outfit; `context` is its `modelContext` or the derived outfit description)
  - `withReplyContext(userText: string, target: ReplyTarget | null): string` returning `userText` unchanged for null, otherwise `[Replying about this look shown earlier: {context}]\n{userText}`
  - `agent.send(text, { replyTo?: ReplyTarget })`: the visible user message shows only `text`; `withReplyContext` output is what the model receives and what is stored as that user message's `modelContext`.

- [ ] **Step 1: Write the failing tests.** Exact string for `withReplyContext`; null target returns the text unchanged; `buildReplyTarget` on a non-outfit message is null; on an outfit message the title is the outfit name.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement and wire.** Each outfit card gets an `Ask about this look` button that sets the target and focuses the input. `ReplyTargetChip` (`Asking about: {title}`, with a remove button) sits above the input. Sending clears the target.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 8: Verification

- [ ] **Step 1: Full chat suite.** `CI=true npx jest src/features/chat src/lib/store --runInBand --forceExit`. Expected: all pass.
- [ ] **Step 2: Type check.** `npx tsc --noEmit` shows no new errors against the pre-phase baseline.
- [ ] **Step 3: Build a development client** (needed for `expo-clipboard`) and check on a device, reporting honestly anything not checked: stop mid-reply; copy; try again; edit and resend, then restart the app and confirm the removed messages are gone; scroll up during a long reply; thumbs down with each reason; follow-up chips disappear after the next message; ask about a look.
- [ ] **Step 4: Accessibility pass.** With VoiceOver, every new control announces its label and the reason chips are reachable in order.
