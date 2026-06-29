# Weekly Planner Pill Confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate weekly-context choices from the final planning confirmation so `Plan now` and `Keep planning` never appear mixed with topic pills.

**Architecture:** Add a dedicated `confirm` step to the existing pure weekly-context state machine. Return confirmation actions separately from choice pills, then render those actions in a dedicated full-width container in the existing chat message.

**Tech Stack:** TypeScript, React Native, Jest, Expo/Metro

---

### Task 1: Confirmation State Machine

**Files:**
- Modify: `src/features/chat/weeklyPlanningContext.ts`
- Test: `src/features/chat/__tests__/weeklyPlanningContext.test.ts`

- [ ] **Step 1: Write failing confirmation-state tests**

Add assertions that a completed context block enters `confirm`, exposes no choice pills, and exposes only `plan-now` and `keep-planning` actions. Add a second test proving `keep-planning` restores topic pills while preserving context.

```ts
expect(session.step).toBe('confirm');
expect(view.pills).toEqual([]);
expect(view.actions.map(action => action.id)).toEqual(['plan-now', 'keep-planning']);
```

- [ ] **Step 2: Run the focused test and verify failure**

Run:

```bash
npx jest --runInBand src/features/chat/__tests__/weeklyPlanningContext.test.ts
```

Expected: FAIL because `confirm` and `actions` do not exist.

- [ ] **Step 3: Implement the confirmation state**

Add `confirm` to `WeeklyContextStep`, add `actions` to `WeeklyContextView`, and transition completed blocks to `confirm`. Keep choices and actions mutually exclusive.

```ts
if (session.step === 'confirm') {
  return {
    question: 'Ready to plan your week?',
    pills: [],
    actions: [
      { id: 'plan-now', label: 'Plan now', kind: 'action' },
      { id: 'keep-planning', label: 'Keep planning', kind: 'action' },
    ],
    canPlan: true,
  };
}
```

- [ ] **Step 4: Run the focused test and verify it passes**

Run the same Jest command. Expected: all weekly-context tests pass.

### Task 2: Organized Confirmation Layout

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx`

- [ ] **Step 1: Render choices and actions separately**

Render `contextView.pills` only in the wrapping choice row. Render `contextView.actions` in a separate confirmation container.

```tsx
<View style={styles.weeklyConfirmationActions}>
  <TouchableOpacity style={styles.weeklyPlanNowButton}>...</TouchableOpacity>
  <TouchableOpacity style={styles.weeklyKeepPlanningButton}>...</TouchableOpacity>
</View>
```

- [ ] **Step 2: Make hierarchy explicit**

Use a full-width dark primary button for `Plan now` and a full-width bordered secondary button for `Keep planning`. Do not render either action in `quickPromptRow`.

- [ ] **Step 3: Verify bundle resolution**

Run:

```bash
npx expo export --platform ios --output-dir /tmp/glook-weekly-pill-confirmation
```

Expected: iOS bundle exports successfully.

### Task 3: Regression Verification

**Files:**
- Test: `src/features/chat/__tests__/weeklyPlanningContext.test.ts`

- [ ] **Step 1: Run the full test suite**

```bash
npm test -- --runInBand --forceExit
```

Expected: all suites pass.

- [ ] **Step 2: Check formatting and changed-file TypeScript errors**

Run `git diff --check` and `npx tsc --noEmit`. Confirm no new errors reference `weeklyPlanningContext.ts` or `GeminiChatScreen.tsx`; record existing repository-wide errors separately.
