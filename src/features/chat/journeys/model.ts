import type { SearchResult } from '../../../services/search';
import type { PlannedOutfit, WardrobeCategory } from '../../planner/types';

export type JourneyKind = 'shopping' | 'signature';
export type JourneyStep = 'goal' | 'lifestyle' | 'comfort' | 'palette' | 'budgetMode' | 'currency' | 'amount' | 'review' | 'feedback' | 'done';
export interface StyleFeedback {
  id: string;
  styleId: string;
  verdict: 'like' | 'not_me' | 'worn';
  reason: string;
  itemIds: string[];
  at: string;
}
export interface SignatureStyle {
  version: 1;
  goal: string;
  lifestyle: string;
  comfort: string;
  palette: string;
  preferredStyles: string[];
  feedback: StyleFeedback[];
  updatedAt: string;
}
export interface JourneyChoice { id: string; label: string }
export interface JourneyPriority {
  id: string;
  title: string;
  reason: string;
  query: string;
  category: WardrobeCategory;
  wardrobeIds: string[];
  products?: SearchResult[];
  searchStatus?: 'empty' | 'loaded' | 'error';
  budgetCeiling?: number;
}
export interface StyleDirection {
  id: string;
  styleId: string;
  title: string;
  reason: string;
  products: SearchResult[];
  outfit?: PlannedOutfit;
}
export interface JourneyPlan { intro: string; priorities: JourneyPriority[]; directions: StyleDirection[] }
export interface StylingJourney {
  version: 1;
  id: string;
  kind: JourneyKind;
  ownerUserId?: string;
  step: JourneyStep;
  answers: Partial<Record<JourneyStep, string>>;
  plan?: JourneyPlan;
  selectedStyles: string[];
  feedback: StyleFeedback[];
  feedbackStyleId?: string;
  feedbackVerdict?: StyleFeedback['verdict'];
  previousBlueprint?: SignatureStyle;
  saved?: boolean;
  dismissedPriorityIds?: string[];
  /** Free-text reactions to a shopping plan, newest last (kept out of `answers.goal`). */
  refinements?: string[];
  /** What the shopper was looking at when they refined, so the next plan adjusts it instead of starting over. */
  refineFrom?: RefineSnapshot[];
  /** The shopper typed their own request: ask only what it leaves out. */
  typedBrief?: boolean;
  /** Retain the shopper's intent to see products across edits, retries and reopening. */
  optionsRequested?: boolean;
  optionsLoading?: boolean;
  editingBudget?: boolean;
  skippedAdditions?: Array<Pick<JourneyPriority, 'title' | 'query' | 'category'>>;
  error?: string;
}
export interface RefineSnapshot { title: string; query: string; category: WardrobeCategory; shown: string[] }

type BriefAnswers = Partial<Record<JourneyStep, string>>;
const OCCASION = /\b(trip|travel\w*|vacation|holiday|getaway|honeymoon|beach|resort|cruise|wedding|party|parties|festival|concert|gala|prom|graduation|birthday|date|dinner|brunch|night out|club\w*|work|office|interview|meeting|conference|business|school|campus|class|gym|workout|hik\w*|ski\w*|camping|church|funeral|shower|everyday|daily|weekends?|casual|lounging|summer|winter|spring|fall|autumn|rainy|snow\w*)\b/i;
const NO_BUDGET = /\b(any price|no budget|price (?:doesn[’']?t|does not) matter|money is no object|all price)/i;
const AMOUNT = /(?:(us\$|c\$|ca\$|\$)\s?(\d[\d,]*(?:\.\d{1,2})?))|(?:(\d[\d,]*(?:\.\d{1,2})?)\s?(usd|cad|dollars?|bucks)\b)|(?:\b(usd|cad)\s?(\d[\d,]*(?:\.\d{1,2})?))/i;

/** What a typed shopping request already says about occasion and budget. Never guesses a currency. */
export function readShoppingBrief(text: string): BriefAnswers {
  const found: BriefAnswers = {};
  if (OCCASION.test(text)) found.lifestyle = 'As described in the request';
  if (NO_BUDGET.test(text)) {
    found.budgetMode = 'Explore all price levels';
    return found;
  }
  const m = text.match(AMOUNT);
  if (!m) return found;
  const amount = (m[2] || m[3] || m[6] || '').replace(/,/g, '');
  if (!(Number(amount) > 0)) return found;
  const unit = (m[1] || m[4] || m[5] || '').toLowerCase();
  const currency = unit === 'usd' || unit === 'us$' ? 'USD' : unit === 'cad' || unit === 'c$' || unit === 'ca$' ? 'CAD' : undefined;
  const perPiece = /\b(per (?:piece|item)|each|apiece)\b/i.test(text);
  const total = !perPiece && /\b(total|altogether|overall|all together|in all|budget)\b/i.test(text);
  found.budgetMode = total ? 'A total for this trip' : 'A limit per piece';
  found.amount = amount;
  if (currency) found.currency = currency;
  return found;
}

/** Next question for a typed request: only what it hasn't answered yet. */
function nextTypedBriefStep(a: BriefAnswers): JourneyStep {
  if (!a.lifestyle) return 'lifestyle';
  if (!a.budgetMode) return 'budgetMode';
  if (a.budgetMode === 'Explore all price levels') return 'review';
  if (!a.amount) return 'amount';
  return 'review';
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 800);
export const JOURNEY_TITLES = { shopping: 'Let’s go shopping', signature: 'Build my signature style' };
export function defaultShoppingCurrency(locale = Intl.DateTimeFormat().resolvedOptions().locale): 'USD' | 'CAD' {
  return /(?:-|_)CA\b/i.test(locale) ? 'CAD' : 'USD';
}
export function createJourney(kind: JourneyKind, previousBlueprint?: SignatureStyle, currency = defaultShoppingCurrency()): StylingJourney {
  return { version: 1, id: `journey-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind, step: 'goal', answers: kind === 'shopping' ? { currency } : {}, selectedStyles: previousBlueprint?.preferredStyles ?? [], feedback: [], previousBlueprint };
}
/** Resume an older saved intake without bringing back the removed currency question. */
export function normalizeShoppingIntake(s: StylingJourney): StylingJourney {
  if (s.kind !== 'shopping') return s;
  return { ...s, answers: { ...s.answers, currency: s.answers.currency ?? defaultShoppingCurrency() }, step: s.step === 'currency' ? 'amount' : s.step };
}
export function journeyQuestion(s: StylingJourney): { text: string; choices: JourneyChoice[] } {
  const choices = (...labels: string[]) => labels.map(label => ({ id: label, label }));
  switch (s.step) {
    case 'goal': return s.kind === 'shopping'
      ? { text: 'What would you like to add to your wardrobe? You can name a few pieces, or we can explore what would give you more outfit options.', choices: choices('Help me find useful additions', 'Refresh my everyday wardrobe', 'Shop for work', 'Something for going out') }
      : { text: s.previousBlueprint ? `Your current direction is “${s.previousBlueprint.goal}”. Where would you like to take your style next?` : 'How would you like your style to feel? Tell me what you like now and what you would love to explore.', choices: choices('More polished', 'More expressive', 'Comfortable but put together', 'Help me explore') };
    case 'lifestyle': return { text: 'Where would you like these looks to work hardest for you?', choices: choices('Work and everyday life', 'Weekends and downtime', 'Social plans and occasions', 'A mix of everything') };
    case 'comfort': return { text: s.previousBlueprint ? `You previously told me: “${s.previousBlueprint.comfort}”. What should I keep in mind about fit, comfort or anything you want to avoid?` : 'What feels good to wear—and what would you rather avoid? You can mention fit, coverage, fabrics or anything else.', choices: choices(...(s.previousBlueprint ? ['Keep my comfort preferences'] : []), 'Relaxed fits', 'Tailored, with room to move', 'Fitted pieces', 'No strong preferences') };
    case 'palette': return { text: 'Which colors would you enjoy wearing more? You can also tell me colors you want to avoid.', choices: choices('Mostly neutrals', 'Earth tones', 'Brighter colors', 'A mix—help me explore') };
    case 'budgetMode': if (s.typedBrief) return { text: 'Got it. Is there a budget I should keep to?', choices: choices('Explore all price levels', 'A limit per piece', 'A total for this trip') };
      return { text: 'How would you like to handle the budget for this shopping trip?', choices: choices('Explore all price levels', 'A limit per piece', 'A total for this trip') };
    case 'currency': if (s.typedBrief && s.answers.amount) return { text: `Got it. Is that ${s.answers.amount} in USD or CAD? I’ll keep the shops’ actual currency labels on every item.`, choices: choices('USD', 'CAD') };
      return { text: 'Which currency is your budget in? I’ll keep the shops’ actual currency labels on every item.', choices: choices('USD', 'CAD') };
    case 'amount': return { text: s.answers.budgetMode === 'A total for this trip' ? `What is your total budget in ${s.answers.currency}?` : `What is the most you would like to spend per piece in ${s.answers.currency}?`, choices: [] };
    case 'feedback': return s.feedbackVerdict === 'worn'
      ? { text: 'How did this look feel when you wore it? What would you keep or change next time?', choices: choices('I felt comfortable', 'I felt confident', 'I wanted to change something', 'I wouldn’t wear it again') }
      : { text: s.feedbackVerdict === 'like' ? 'What feels right about this direction? Tell me what you would keep or change.' : 'What doesn’t feel like you about this direction?', choices: choices('The colors', 'The fit and shapes', 'How dressed up it feels', 'The overall feeling') };
    case 'review': return { text: s.plan?.intro ?? 'Let’s put your direction together.', choices: [] };
    default: return { text: s.saved ? 'Your signature style is saved. You can refine it whenever your taste changes.' : 'We can pick this up whenever you’re ready.', choices: [] };
  }
}
export function answerJourney(s: StylingJourney, value: string): StylingJourney {
  s = normalizeShoppingIntake(s);
  const answer = clean(value);
  if (!answer) return s;
  if (s.step === 'review' || s.step === 'done') return s;
  const money = s.step === 'amount' ? readShoppingBrief(answer) : {};
  const amount = money.amount ?? answer.replace(/,/g, '');
  const validMoneyInput = /^(?:(?:USD|CAD|US\$|CA\$|C\$|\$)\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:USD|CAD|dollars?|bucks))?$/i.test(answer);
  if (s.step === 'amount' && (!validMoneyInput || !/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)) {
    return { ...s, error: 'Please enter a positive amount, such as 150. You can also go back and explore all price levels.' };
  }
  // "Or tell Gem in your own words": a typed shopping request (not a chip) is
  // the brief itself. Keep what it already says (a Bali trip answers "where";
  // "under 80 CAD" answers the budget) and ask only what it leaves out.
  // Comfort uses saved preferences rather than another question.
  if (s.kind === 'shopping' && s.step === 'goal' && !journeyQuestion(s).choices.some(c => c.label === answer)) {
    const answers: BriefAnswers = {
      ...s.answers,
      goal: answer,
      ...(s.previousBlueprint?.comfort ? { comfort: s.previousBlueprint.comfort } : {}),
      ...readShoppingBrief(answer),
    };
    return { ...s, typedBrief: true, answers, step: nextTypedBriefStep(answers), error: undefined };
  }
  const answers = { ...s.answers, [s.step]: s.step === 'amount' ? amount : answer === 'Keep my comfort preferences' ? s.previousBlueprint?.comfort ?? answer : answer, ...(s.step === 'amount' && money.currency ? { currency: money.currency } : {}) };
  const next: Partial<Record<JourneyStep, JourneyStep>> = { goal: 'lifestyle', lifestyle: 'comfort', comfort: s.kind === 'shopping' ? 'budgetMode' : 'palette', palette: 'review', currency: 'amount', amount: 'review' };
  let step = s.step === 'budgetMode' ? answer === 'Explore all price levels' ? 'review' : s.kind === 'shopping' ? 'amount' : 'currency' : next[s.step] ?? s.step;
  if (s.kind === 'shopping' && s.step === 'lifestyle' && s.previousBlueprint?.comfort) {
    answers.comfort = s.previousBlueprint.comfort;
    step = 'budgetMode';
  }
  // A typed budget answer must explicitly choose its meaning, never become a hidden cap.
  if (s.step === 'budgetMode' && !['Explore all price levels', 'A limit per piece', 'A total for this trip'].includes(answer)) return { ...s, error: 'Choose all price levels, a limit per piece, or a total budget below.' };
  if (s.step === 'currency' && !['USD', 'CAD'].includes(answer.toUpperCase())) return { ...s, error: 'Please choose USD or CAD for this budget.' };
  const finalAnswers = { ...answers, ...(s.step === 'currency' ? { currency: answer.toUpperCase() } : {}) };
  if (s.typedBrief) {
    if (s.step === 'budgetMode' && answer !== 'Explore all price levels') {
      // Keep the session currency; only the amount needs answering.
      delete finalAnswers.amount;
      finalAnswers.budgetMode = answer;
    }
    step = nextTypedBriefStep(finalAnswers);
  }
  return { ...s, answers: finalAnswers, step, error: undefined };
}
export function journeyBudget(s: StylingJourney, priorityCount = 1): { currency: string; ceiling: number } | null {
  if (s.answers.budgetMode === 'Explore all price levels' || !s.answers.amount || !s.answers.currency) return null;
  const amount = Number(s.answers.amount.replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { currency: s.answers.currency, ceiling: s.answers.budgetMode === 'A total for this trip' ? Math.floor(amount / Math.max(1, priorityCount) * 100) / 100 : amount };
}

/** Update money before generating prose. Bare numbers are accepted only by the amount question. */
export function refineShoppingBudget(s: StylingJourney, text: string): StylingJourney | null {
  if (s.kind !== 'shopping' || !/\bbudget\b|\b(?:spend|spending)\b/i.test(text)) return null;
  if (/\b(?:do not|don['’]t)\b/i.test(text)) return { ...s, error: 'Your budget is unchanged. Tell me the new amount if you want to change it.' };
  if (NO_BUDGET.test(text)) return { ...s, answers: { ...s.answers, budgetMode: 'Explore all price levels', amount: undefined }, error: undefined };
  const numbers = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  // Multiple numbers, negations and ranges need clarification, never an optimistic acknowledgement.
  if (numbers.length !== 1 || /\b(?:not|don['’]t|between|or)\b|[-–]\s*\d/i.test(text)) {
    return { ...s, error: 'What should the new budget be? For example, “Set my budget to 400”.' };
  }
  let amount = Number(numbers[0].replace(/,/g, ''));
  if (/\bby\b/i.test(text)) {
    const previous = Number(s.answers.amount?.replace(/,/g, ''));
    const increase = /\b(increase|raise|add|up)\b/i.test(text);
    const decrease = /\b(decrease|reduce|lower|cut|down)\b/i.test(text);
    if (!Number.isFinite(previous) || increase === decrease || s.answers.budgetMode === 'Explore all price levels') {
      return { ...s, error: 'Please tell me the new budget amount, such as “Set my budget to 400”.' };
    }
    amount = previous + (increase ? amount : -amount);
  }
  if (!Number.isFinite(amount) || amount <= 0 || !/^\d[\d,]*(?:\.\d{1,2})?$/.test(numbers[0])) {
    return { ...s, error: 'Please enter a positive budget with no more than two decimal places.' };
  }
  const explicit = readShoppingBrief(text);
  const perPiece = /\b(per (?:piece|item)|each|apiece)\b/i.test(text);
  const total = /\b(total|overall|altogether)\b/i.test(text);
  const budgetMode = perPiece ? 'A limit per piece' : total ? 'A total for this trip' : s.answers.budgetMode;
  if (!budgetMode || budgetMode === 'Explore all price levels') {
    return { ...s, error: 'Is that a total budget or a limit per piece? Tell me, for example, “Total budget 400”.' };
  }
  const currency = explicit.currency ?? s.answers.currency;
  if (!currency) return { ...s, error: 'Please include USD or CAD with the new budget.' };
  return { ...s, answers: { ...s.answers, budgetMode, currency, amount: String(Math.round(amount * 100) / 100) }, error: undefined };
}
export function blueprintFromJourney(s: StylingJourney): SignatureStyle {
  return { version: 1, goal: s.answers.goal ?? '', lifestyle: s.answers.lifestyle ?? '', comfort: s.answers.comfort ?? '', palette: s.answers.palette ?? '', preferredStyles: [...new Set(s.selectedStyles)], feedback: [...(s.previousBlueprint?.feedback ?? []), ...s.feedback].slice(-80), updatedAt: new Date().toISOString() };
}
export function signatureStyleContext(style: SignatureStyle | null | undefined): string | null {
  if (!style) return null;
  return ['Latest user-confirmed signature style, superseding conflicting older style notes (preferences, not rules; the current request can override them):', `Goal: ${style.goal}`, `Where: ${style.lifestyle}`, `Comfort and avoidances: ${style.comfort}`, `Color preferences: ${style.palette}`, `Liked style directions: ${style.preferredStyles.join(', ') || 'Still exploring'}`, ...style.feedback.slice(-8).map(f => `${f.verdict === 'worn' ? 'User reported wearing' : f.verdict === 'like' ? 'Visually liked' : 'Visually did not like'} ${f.styleId}: ${f.reason}`), 'A visual preference, save or try-on does not establish ownership, purchase, fit or actual wear.'].join('\n');
}
export function parseSignatureStyle(value: unknown): SignatureStyle | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as SignatureStyle;
  if (s.version !== 1 || !['goal', 'lifestyle', 'comfort', 'palette', 'updatedAt'].every(k => typeof (s as any)[k] === 'string') || !Array.isArray(s.preferredStyles) || !Array.isArray(s.feedback)) return null;
  return { ...s, goal: clean(s.goal), lifestyle: clean(s.lifestyle), comfort: clean(s.comfort), palette: clean(s.palette), preferredStyles: s.preferredStyles.filter(v => typeof v === 'string').slice(0, 12), feedback: s.feedback.filter(f => f && typeof f.id === 'string' && typeof f.styleId === 'string' && ['like', 'not_me', 'worn'].includes(f.verdict) && typeof f.reason === 'string' && Array.isArray(f.itemIds) && typeof f.at === 'string').slice(-80) };
}
