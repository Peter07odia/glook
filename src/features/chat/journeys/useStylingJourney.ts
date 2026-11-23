import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../types';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { signatureStyleService } from '../../../services/signatureStyleService';
import { catalogBrowseService } from '../../../services/catalogBrowseService';
import { answerJourney, blueprintFromJourney, createJourney, defaultShoppingCurrency, journeyQuestion, normalizeShoppingIntake, refineShoppingBudget, JOURNEY_TITLES, type JourneyKind, type StylingJourney } from './model';
import { allocateShoppingBudgets, pickCatalogOptions, proposeJourney } from './journeyService';
import { searchShoppingPriority } from './guidedShoppingSearch';

export interface JourneyDeps {
  userId?: string;
  gender: 'male' | 'female' | null;
  messages: ChatMessage[];
  appendMessage: (message: ChatMessage) => void;
  persistMessage: (message: ChatMessage) => Promise<unknown>;
  loadWardrobe: () => Promise<SavedWardrobeItem[]>;
}
const listNames = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
/** Say exactly which additions found products, so an empty group is never presented as "real options". */
export function shopSummary(priorities: Array<{ title: string; searchStatus?: string }>): string {
  if (!priorities.length) return 'You’ve set every addition aside. Refine your answers to explore another direction.';
  const found = priorities.filter(p => p.searchStatus === 'loaded').map(p => p.title);
  const missing = priorities.filter(p => p.searchStatus !== 'loaded').map(p => p.title);
  if (!missing.length) return 'Here are real options for each addition. Tap a piece for its photos, Shop or Try On.';
  if (!found.length) return `I couldn’t find good matches for ${listNames(missing)} in your budget. Tell me what to change—another colour, a different style—or explore all price levels.`;
  return `Here are real options for ${listNames(found)}. I couldn’t find a good match for ${listNames(missing)} in your budget—tell me what to change, like another colour or style, or explore all price levels.`;
}
export function useStylingJourney(deps: JourneyDeps) {
  const depsRef = useRef(deps); depsRef.current = deps;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const latest = [...deps.messages].reverse().find(m => m.stylingJourney && (!m.stylingJourney.ownerUserId || m.stylingJourney.ownerUserId === deps.userId));
  const activeRef = useRef(latest?.stylingJourney); activeRef.current = latest?.stylingJourney ? normalizeShoppingIntake(latest.stylingJourney) : undefined;
  const reset = useCallback(() => { generation.current += 1; busyRef.current = false; setBusy(false); activeRef.current = undefined; }, []);
  useEffect(() => {
    generation.current += 1; busyRef.current = false; setBusy(false);
    return () => { generation.current += 1; };
  }, [deps.userId]);
  const emit = useCallback(async (state: StylingJourney | undefined, text: string, isUser = false, imageAttachment?: ChatMessage['imageAttachment']) => {
    const ownedState = state ? { ...state, ownerUserId: state.ownerUserId ?? depsRef.current.userId } : undefined;
    const message: ChatMessage = { id: `${Date.now()}-journey-${Math.random().toString(36).slice(2, 8)}`, text, isUser, timestamp: new Date(), ...(ownedState ? { stylingJourney: ownedState } : {}), ...(imageAttachment ? { imageAttachment } : {}) };
    depsRef.current.appendMessage(message);
    if (ownedState) activeRef.current = ownedState;
    await depsRef.current.persistMessage(message);
  }, []);
  const run = useCallback(async (work: (current: () => boolean) => Promise<void>) => {
    if (busyRef.current) return;
    const token = ++generation.current;
    busyRef.current = true; setBusy(true);
    const current = () => generation.current === token;
    try { await work(current); }
    finally { if (current()) { busyRef.current = false; setBusy(false); } }
  }, []);
  const loadOptions = useCallback(async (s: StylingJourney, current: () => boolean, acknowledgement = '') => {
    if (!s.plan) return;
    const pending: StylingJourney = { ...s, optionsRequested: true, optionsLoading: true, error: undefined, plan: { ...s.plan, priorities: s.plan.priorities.map(p => ({ ...p, products: undefined, searchStatus: undefined, budgetCeiling: undefined })) } };
    await emit(pending, `${acknowledgement ? `${acknowledgement} ` : ''}I’m finding matching pieces.`);
    if (!current()) return;
    const activePriorities = s.plan.priorities.filter(p => !s.dismissedPriorityIds?.includes(p.id));
    const { gender } = depsRef.current;
    const market = (s.answers.currency ?? defaultShoppingCurrency()) === 'CAD' ? 'ca' : 'us';
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 30000);
    try {
      const [catalog, ...searches] = await Promise.allSettled([
        catalogBrowseService.loadIndex(),
        ...activePriorities.map(p => searchShoppingPriority(p, gender, market, controller.signal)),
      ]);
      if (!current()) return;
      const index = catalog.status === 'fulfilled' ? catalog.value : [];
      const online = new Map(activePriorities.flatMap((p, i) => {
        const result = searches[i];
        return result?.status === 'fulfilled' ? [[p.id, result.value] as const] : [];
      }));
      if (catalog.status === 'rejected' && activePriorities.length && !online.size) throw catalog.reason;
      const count = activePriorities.length;
      const allocations = allocateShoppingBudgets(index, activePriorities, pending, gender, online);
      const priorities = pending.plan!.priorities.map(p => {
        if (s.dismissedPriorityIds?.includes(p.id)) return p;
        const budgetCeiling = allocations?.[p.id];
        const scoped = budgetCeiling === undefined ? pending : { ...pending, answers: { ...pending.answers, budgetMode: 'A limit per piece', amount: String(budgetCeiling) } };
        const products = budgetCeiling === 0 ? [] : pickCatalogOptions(index, p, scoped, gender, count, 6, online.get(p.id));
        return { ...p, products, budgetCeiling, searchStatus: products.length ? 'loaded' as const : 'empty' as const };
      });
      const visible = priorities.filter(p => !s.dismissedPriorityIds?.includes(p.id));
      const matched = visible.filter(p => p.products?.length).length;
      const summary = !visible.length ? 'You’ve skipped every addition. Tell me what you’d like to look for instead.' : matched === 0 ? 'I couldn’t find suitable options with these preferences. You can change the brief or skip an addition.' : `Options found for ${matched} of ${visible.length} additions. Tap a piece to view its details.`;
      const error = count && online.size < count ? 'Some online results couldn’t load. Tap Retry options to search again.'
        : count && catalog.status === 'rejected' ? 'The Glook catalog couldn’t load. Tap Retry options to search again.' : undefined;
      await emit({ ...pending, optionsLoading: false, error, plan: { ...pending.plan!, priorities } }, `${acknowledgement ? `${acknowledgement} ` : ''}${summary}`);
    } catch {
      if (current()) await emit({ ...pending, optionsLoading: false, error: 'Your changes are saved, but product options couldn’t load. Tap Retry options.' }, 'I couldn’t refresh the products. Your shopping brief is still here.');
    } finally {
      clearTimeout(deadline);
    }
  }, [emit]);
  const prepare = useCallback(async (s: StylingJourney, current: () => boolean, pendingText?: string) => {
    const pending = { ...s, optionsLoading: false, skippedAdditions: s.skippedAdditions ?? s.plan?.priorities.filter(p => s.dismissedPriorityIds?.includes(p.id)).map(p => ({ title: p.title, query: p.query, category: p.category })), plan: undefined };
    try {
      await emit(pending, pendingText ?? (s.kind === 'shopping' ? 'I’m checking how a few additions could work with your saved wardrobe.' : 'I’m putting together a few directions for you to explore.'));
      if (!current()) return;
      const wardrobe = await depsRef.current.loadWardrobe();
      if (!current()) return;
      const plan = await proposeJourney(s, wardrobe, depsRef.current.gender);
      if (!current()) return;
      // Generated priority IDs are positional. Never apply an old skipped ID to a different item.
      const skipped = s.skippedAdditions ?? s.plan?.priorities.filter(p => s.dismissedPriorityIds?.includes(p.id)) ?? [];
      const dismissedPriorityIds = plan.priorities.filter(p => skipped.some(old => old.category === p.category && (old.query.toLowerCase() === p.query.toLowerCase() || old.title.toLowerCase() === p.title.toLowerCase()))).map(p => p.id);
      const next = { ...s, plan, skippedAdditions: skipped, dismissedPriorityIds, error: undefined };
      if (s.kind === 'shopping' && s.optionsRequested) await loadOptions(next, current);
      else await emit(next, plan.intro);
    } catch {
      if (current()) await emit({ ...pending, error: 'I couldn’t finish those suggestions. Your answers are still here—please try again.' }, 'Your answers are saved in this conversation. Let’s try those suggestions again.');
    }
  }, [emit, loadOptions]);
  const start = useCallback((kind: JourneyKind) => run(async current => {
    if (!depsRef.current.userId) { await emit(undefined, 'Please sign in to personalize this with your wardrobe and save your style.'); return; }
    await emit(undefined, `${JOURNEY_TITLES[kind]}.`, true);
    try {
      const [previous, wardrobe] = await Promise.all([signatureStyleService.get(depsRef.current.userId), depsRef.current.loadWardrobe()]);
      if (!current()) return;
      const knownCurrency = [...depsRef.current.messages].reverse().find(m => m.stylingJourney?.ownerUserId === depsRef.current.userId && ['USD', 'CAD'].includes(m.stylingJourney.answers.currency ?? ''))?.stylingJourney?.answers.currency as 'USD' | 'CAD' | undefined;
      const s = createJourney(kind, previous ?? undefined, knownCurrency);
      await emit(s, `${wardrobe.length ? 'I’ll use your wardrobe as a starting point. ' : 'We can explore your style even before you add wardrobe pieces. '}${journeyQuestion(s).text}`);
    } catch {
      if (current()) await emit({ ...createJourney(kind), error: 'Your saved style could not load. Try again before we continue.' }, 'I couldn’t load your saved preferences. Tap Retry to try again.');
    }
  }), [emit, run]);
  const reply = useCallback((text: string, photo?: ChatMessage['imageAttachment'], photoContext?: string) => run(async current => {
    const s = activeRef.current;
    if (!s || s.step === 'done') return;
    await emit(undefined, text, true, photo);
    if (!current()) return;
    if (/^(stop|cancel|exit|leave|never ?mind)[.!]?$/i.test(text.trim())) { await emit({ ...s, step: 'done', saved: false }, 'We can pick this up another time.'); return; }
    if (s.error && !s.plan && s.step === 'goal') return;
    if (s.step === 'review') {
      // What the shopper was looking at, so the next plan adjusts it instead of starting over.
      const refineFrom = s.plan?.priorities.length ? s.plan.priorities.map(p => ({ title: p.title, query: p.query, category: p.category, shown: (p.products ?? []).map(x => `${x.title}${x.catalog?.currentColor ? ` (${x.catalog.currentColor})` : ''}`) })) : s.refineFrom;
      // Shopping reactions also join the comfort notes, which filter products (e.g. "no heels").
      const withRefinement = (j: StylingJourney): StylingJourney => ({ ...j, refinements: [...(j.refinements ?? []), text.trim().slice(0, 600)].slice(-5), refineFrom, error: undefined, ...(j.kind === 'shopping' ? { answers: { ...j.answers, comfort: `${j.answers.comfort ?? ''}\n${text}`.slice(-1600) } } : {}) });
      const budget = refineShoppingBudget(s, text);
      if (budget) {
        if (budget.error) { await emit(budget, budget.error); return; }
        const next = { ...budget, optionsRequested: true };
        // A budget change plus another request ("$200 total and no heels") also adjusts the plan.
        if (/\b(?:and|also|but)\b/i.test(text)) { await prepare(withRefinement(next), current, 'Let me adjust those picks.'); return; }
        const acknowledgement = next.answers.budgetMode === 'Explore all price levels' ? 'Your budget limit is removed.' : `Your ${next.answers.budgetMode === 'A total for this trip' ? 'total budget' : 'per-piece limit'} is now ${next.answers.currency} ${next.answers.amount}.`;
        if (next.plan) await loadOptions(next, current, acknowledgement);
        else await prepare(next, current);
        return;
      }
      // A free-text reaction adjusts the plan the shopper is looking at (never a hidden search):
      // the next plan sees what was shown, answers any question, and keeps what they liked.
      const revised = withRefinement({ ...s, optionsRequested: s.optionsRequested || s.plan?.priorities.some(p => p.searchStatus) });
      await prepare(revised, current, s.kind === 'shopping' ? 'Let me adjust those picks.' : undefined); return;
    }
    if (s.step === 'feedback' && s.feedbackStyleId && s.feedbackVerdict) {
      const feedback = { id: `${Date.now()}-${s.feedbackStyleId}`, styleId: s.feedbackStyleId, verdict: s.feedbackVerdict, reason: text.trim().slice(0, 800), itemIds: s.plan?.directions.find(d => d.styleId === s.feedbackStyleId)?.outfit?.items.map(i => i.id) ?? s.plan?.directions.find(d => d.styleId === s.feedbackStyleId)?.products.map(p => p.id) ?? [], at: new Date().toISOString() };
      await emit({ ...s, step: 'review', feedback: [...s.feedback.filter(f => f.styleId !== feedback.styleId || f.verdict !== feedback.verdict), feedback], feedbackStyleId: undefined, feedbackVerdict: undefined }, 'Got it. You can explore another direction, refine your answers, or save your style below.');
      return;
    }
    const next = answerJourney(s, photoContext ? `${text}\nReference photo: ${photoContext}` : text);
    if (next.error) { await emit(next, next.error); return; }
    if (s.editingBudget && next.step === 'review') {
      const updated = { ...next, editingBudget: undefined, optionsRequested: true };
      if (updated.plan) await loadOptions(updated, current, updated.answers.budgetMode === 'Explore all price levels' ? 'Your budget limit is removed.' : `Your budget is now ${updated.answers.currency} ${updated.answers.amount}.`);
      else await prepare(updated, current);
      return;
    }
    if (next.step === 'review') await prepare(next, current);
    else await emit(next, journeyQuestion(next).text);
  }), [emit, prepare, loadOptions, run]);
  const action = useCallback((message: ChatMessage, actionId: string) => run(async current => {
    const s = activeRef.current;
    if (!s || message.stylingJourney?.id !== s.id || depsRef.current.messages.filter(m => m.stylingJourney).slice(-1)[0]?.id !== message.id) return;
    if (actionId === 'retry-start') {
      try {
        const previous = await signatureStyleService.get(depsRef.current.userId!, true);
        if (current()) { const next = createJourney(s.kind, previous ?? undefined); await emit(next, journeyQuestion(next).text); }
      } catch { if (current()) await emit(s, 'Your saved preferences still couldn’t load. Please try again.'); }
      return;
    }
    if (actionId === 'retry') { await prepare({ ...s, error: undefined }, current); return; }
    if (actionId === 'edit' && s.kind === 'shopping') {
      await emit({ ...s, error: undefined }, 'What would you like to change? Tell me below—for example, “Only flat sandals” or “Increase my budget to 400”. I’ll keep your trip and other preferences.'); return;
    }
    if (actionId === 'budget' && s.kind === 'shopping') {
      const next = { ...s, editingBudget: true, step: s.answers.currency && s.answers.budgetMode !== 'Explore all price levels' ? 'amount' as const : 'budgetMode' as const, error: undefined };
      await emit(next, journeyQuestion(next).text); return;
    }
    if (actionId === 'edit' || actionId === 'refine') {
      const next = createJourney(s.kind, s.kind === 'signature' ? blueprintFromJourney(s) : s.previousBlueprint);
      await emit(next, journeyQuestion(next).text); return;
    }
    if (actionId === 'all-prices') {
      const next = { ...s, step: 'review' as const, editingBudget: undefined, answers: { ...s.answers, budgetMode: 'Explore all price levels', amount: undefined, currency: undefined }, error: undefined };
      if (next.plan) await loadOptions(next, current, 'Your budget limit is removed.');
      else await prepare(next, current);
      return;
    }
    if (actionId === 'finish') { await emit({ ...s, step: 'done' }, 'You can keep chatting with me about these suggestions anytime.'); return; }
    if (actionId === 'save') {
      if (!s.selectedStyles.length && !s.feedback.length) { await emit(s, 'Tell me what does or doesn’t feel like you before saving.'); return; }
      try {
        await signatureStyleService.save(depsRef.current.userId!, blueprintFromJourney(s));
        if (current()) await emit({ ...s, step: 'done', saved: true, error: undefined }, 'Your signature style is saved. I’ll use it when we shop, plan your week and dress for occasions. You can refine it anytime.');
      } catch { if (current()) await emit({ ...s, error: 'Your style hasn’t been saved yet. Please tap Save my style to try again.' }, 'Your style hasn’t been saved yet. Your choices are still here.'); }
      return;
    }
    if (actionId.startsWith('like:') || actionId.startsWith('not-me:') || actionId.startsWith('worn:')) {
      const [kind, styleId] = actionId.split(':');
      if (!s.plan?.directions.some(d => d.styleId === styleId)) return;
      const selectedStyles = kind === 'like' ? [...new Set([...s.selectedStyles, styleId])] : kind === 'worn' ? s.selectedStyles : s.selectedStyles.filter(id => id !== styleId);
      const next = { ...s, step: 'feedback' as const, selectedStyles, feedbackStyleId: styleId, feedbackVerdict: kind === 'worn' ? 'worn' as const : kind === 'like' ? 'like' as const : 'not_me' as const, error: undefined };
      await emit(next, journeyQuestion(next).text); return;
    }
    if (actionId.startsWith('dismiss:')) {
      const id = actionId.slice(8);
      if (!s.plan?.priorities.some(p => p.id === id)) return;
      const skipped = s.plan.priorities.find(p => p.id === id)!;
      const skippedAdditions = [...(s.skippedAdditions ?? s.plan.priorities.filter(p => s.dismissedPriorityIds?.includes(p.id))), { title: skipped.title, query: skipped.query, category: skipped.category }];
      const next = { ...s, skippedAdditions, dismissedPriorityIds: [...new Set([...(s.dismissedPriorityIds ?? []), id])] };
      if (s.optionsRequested || s.plan.priorities.some(p => p.searchStatus)) await loadOptions(next, current, 'I’ve left that addition out.');
      else await emit(next, 'I’ve left that addition out. We can focus on the others.');
      return;
    }
    if (actionId === 'shop') {
      await loadOptions(s, current);
    }
  }), [emit, prepare, loadOptions, run]);
  return { start, reply, action, reset, busy, latestId: latest?.id, active: latest?.stylingJourney && latest.stylingJourney.step !== 'done' ? latest.stylingJourney : null };
}
