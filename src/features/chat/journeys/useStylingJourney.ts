import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../types';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { signatureStyleService } from '../../../services/signatureStyleService';
import { catalogBrowseService } from '../../../services/catalogBrowseService';
import { answerJourney, blueprintFromJourney, createJourney, journeyQuestion, JOURNEY_TITLES, type JourneyKind, type StylingJourney } from './model';
import { pickCatalogOptions, proposeJourney } from './journeyService';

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
  const activeRef = useRef(latest?.stylingJourney); activeRef.current = latest?.stylingJourney;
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
  const prepare = useCallback(async (s: StylingJourney, current: () => boolean, pendingText?: string) => {
    const pending = { ...s, plan: undefined };
    try {
      await emit(pending, pendingText ?? (s.kind === 'shopping' ? 'I’m checking how a few additions could work with your saved wardrobe.' : 'I’m putting together a few directions for you to explore.'));
      if (!current()) return;
      const wardrobe = await depsRef.current.loadWardrobe();
      if (!current()) return;
      const plan = await proposeJourney(s, wardrobe, depsRef.current.gender);
      if (!current()) return;
      await emit({ ...s, plan, error: undefined }, plan.intro);
    } catch {
      if (current()) await emit({ ...pending, error: 'I couldn’t finish those suggestions. Your answers are still here—please try again.' }, 'Your answers are saved in this conversation. Let’s try those suggestions again.');
    }
  }, [emit]);
  const start = useCallback((kind: JourneyKind) => run(async current => {
    if (!depsRef.current.userId) { await emit(undefined, 'Please sign in to personalize this with your wardrobe and save your style.'); return; }
    await emit(undefined, `${JOURNEY_TITLES[kind]}.`, true);
    try {
      const [previous, wardrobe] = await Promise.all([signatureStyleService.get(depsRef.current.userId), depsRef.current.loadWardrobe()]);
      if (!current()) return;
      const s = createJourney(kind, previous ?? undefined);
      await emit(s, `${wardrobe.length ? `I’ll use the ${wardrobe.length} pieces saved in your wardrobe as a starting point. ` : 'We can explore your style even before you add wardrobe pieces. '}${journeyQuestion(s).text}`);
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
      // A free-text reaction adjusts the plan the shopper is looking at (never a hidden search):
      // the next plan sees what was shown, answers any question, and keeps what they liked.
      const refineFrom = s.plan?.priorities.length ? s.plan.priorities.map(p => ({ title: p.title, query: p.query, category: p.category, shown: (p.products ?? []).map(x => `${x.title}${x.catalog?.currentColor ? ` (${x.catalog.currentColor})` : ''}`).slice(0, 4) })) : s.refineFrom;
      const revised = { ...s, refinements: [...(s.refinements ?? []), text.trim().slice(0, 600)].slice(-5), refineFrom, error: undefined };
      await prepare(revised, current, s.kind === 'shopping' ? 'Let me adjust those picks.' : undefined); return;
    }
    if (s.step === 'feedback' && s.feedbackStyleId && s.feedbackVerdict) {
      const feedback = { id: `${Date.now()}-${s.feedbackStyleId}`, styleId: s.feedbackStyleId, verdict: s.feedbackVerdict, reason: text.trim().slice(0, 800), itemIds: s.plan?.directions.find(d => d.styleId === s.feedbackStyleId)?.outfit?.items.map(i => i.id) ?? s.plan?.directions.find(d => d.styleId === s.feedbackStyleId)?.products.map(p => p.id) ?? [], at: new Date().toISOString() };
      await emit({ ...s, step: 'review', feedback: [...s.feedback.filter(f => f.styleId !== feedback.styleId || f.verdict !== feedback.verdict), feedback], feedbackStyleId: undefined, feedbackVerdict: undefined }, 'Got it. You can explore another direction, refine your answers, or save your style below.');
      return;
    }
    const next = answerJourney(s, photoContext ? `${text}\nReference photo: ${photoContext}` : text);
    if (next.error) { await emit(next, next.error); return; }
    if (next.step === 'review') await prepare(next, current);
    else await emit(next, journeyQuestion(next).text);
  }), [emit, prepare, run]);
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
    if (actionId === 'edit' || actionId === 'refine') {
      const next = createJourney(s.kind, s.kind === 'signature' ? blueprintFromJourney(s) : s.previousBlueprint);
      await emit(next, journeyQuestion(next).text); return;
    }
    if (actionId === 'all-prices') { const next = { ...s, step: 'review' as const, answers: { ...s.answers, budgetMode: 'Explore all price levels', amount: undefined, currency: undefined }, plan: undefined, error: undefined }; await prepare(next, current); return; }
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
      await emit({ ...s, dismissedPriorityIds: [...new Set([...(s.dismissedPriorityIds ?? []), id])] }, 'I’ve left that addition out. We can focus on the others.'); return;
    }
    if (actionId === 'shop') {
      if (!s.plan) return;
      try {
        const index = await catalogBrowseService.loadIndex();
        if (!current()) return;
        const priorities = s.plan.priorities.filter(p => !s.dismissedPriorityIds?.includes(p.id));
        const next = { ...s, plan: { ...s.plan, priorities: priorities.map(p => {
          const products = pickCatalogOptions(index, p, s, depsRef.current.gender, priorities.length);
          return { ...p, products, searchStatus: products.length ? 'loaded' as const : 'empty' as const };
        }) }, error: undefined };
        await emit(next, shopSummary(next.plan.priorities));
      } catch { if (current()) await emit({ ...s, error: 'Product options couldn’t load. Please try Show options again.' }, 'I couldn’t load product options. Your shopping plan is still here.'); }
    }
  }), [emit, prepare, run]);
  return { start, reply, action, reset, busy, latestId: latest?.id, active: latest?.stylingJourney && latest.stylingJourney.step !== 'done' ? latest.stylingJourney : null };
}
