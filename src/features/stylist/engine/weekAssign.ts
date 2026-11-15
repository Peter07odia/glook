/**
 * Week assignment: scarcest day first, each day takes the valid candidate with
 * the best variety-adjusted score. Rotation (a core item at most its category's
 * weekly cap: tops 2, bottoms 3, dresses and sets 2; no repeated core
 * signature) is a hard rule; footwear and core repeats are
 * soft penalties, and a pair already worn twice is dropped whenever any other
 * valid candidate exists. A recipe already used this week costs 6 per prior
 * use ('free' never), a bag already carried 8 per use, and an outer layer already worn 6 per use. Alternatives list
 * distinct cores first. Pure; no
 * runtime services.
 */
import type { Candidate } from './candidates';
import { weeklyCap } from './rotation';

export interface WeekAssignment {
  date: string;
  pick: Candidate | null;
  alternatives: Candidate[];
}

const MAX_ALTERNATIVES = 3;
const FOOTWEAR_REPEAT_PENALTY = 15;
const CORE_REPEAT_PENALTY = 10;
/** Per prior use this week of the same recipe; 'free' is never penalised. */
const RECIPE_REPEAT_PENALTY = 6;
/** Per prior use this week of the same bag, so bags rotate. */
const BAG_REPEAT_PENALTY = 8;
/** Per prior use this week of the same outer layer, so coats rotate when there is a choice. */
const OUTERWEAR_REPEAT_PENALTY = 6;
/** Days a pair of shoes is worn per week whenever another valid option exists. */
export const FOOTWEAR_SOFT_MAX = 2;
/** Days a bag or an outer layer may be chosen per week by a model choice (re-checked by applyChoices). */
export const BAG_WEEKLY_MAX = 2;
export const OUTERWEAR_WEEKLY_MAX = 2;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function assignWeek(input: {
  dates: string[];
  candidatesByDate: Record<string, Candidate[]>;
  preservedUse?: Record<string, number>;
  preservedSignatures?: string[];
  /** Footwear uses on saved days, by footwear id. */
  preservedFootwearUse?: Record<string, number>;
  /** Recipe uses on saved days, by recipe id. */
  preservedRecipeUse?: Record<string, number>;
  /** Bag uses on saved days, by bag id. */
  preservedBagUse?: Record<string, number>;
  /** Outerwear uses on saved days, by item id. */
  preservedOuterwearUse?: Record<string, number>;
  /** Alternatives listed per day; default 3 (the text chooser's options). */
  maxAlternatives?: number;
}): WeekAssignment[] {
  const uses = new Map<string, number>(Object.entries(input.preservedUse ?? {}));
  const footwearUses = new Map<string, number>(Object.entries(input.preservedFootwearUse ?? {}));
  const recipeUses = new Map<string, number>(Object.entries(input.preservedRecipeUse ?? {}));
  const bagUses = new Map<string, number>(Object.entries(input.preservedBagUse ?? {}));
  const outerwearUses = new Map<string, number>(Object.entries(input.preservedOuterwearUse ?? {}));
  const signatures = new Set<string>(input.preservedSignatures ?? []);
  const results = new Map<string, WeekAssignment>();

  /** Scarcity is the number of distinct cores a day can wear; shoe variants do not add options. */
  const count = (d: string) => new Set((input.candidatesByDate[d] ?? []).map((c) => c.signature)).size;
  const order = input.dates
    .map((date, index) => ({ date, index }))
    .sort((a, b) => count(a.date) - count(b.date) || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.index - b.index));

  const shoeUses = (c: Candidate) => footwearUses.get(c.footwear.id) ?? 0;
  const recipeRepeats = (c: Candidate) => (!c.recipe || c.recipe === 'free' ? 0 : recipeUses.get(c.recipe) ?? 0);
  const adjusted = (c: Candidate) =>
    c.score -
    FOOTWEAR_REPEAT_PENALTY * shoeUses(c) -
    RECIPE_REPEAT_PENALTY * recipeRepeats(c) -
    BAG_REPEAT_PENALTY * (c.bag ? bagUses.get(c.bag.id) ?? 0 : 0) -
    OUTERWEAR_REPEAT_PENALTY * (c.outerwear ? outerwearUses.get(c.outerwear.id) ?? 0 : 0) -
    CORE_REPEAT_PENALTY * c.core.reduce((sum, i) => sum + (uses.get(i.id) ?? 0), 0);

  for (const { date } of order) {
    const valid = (input.candidatesByDate[date] ?? []).filter(
      (c) => !signatures.has(c.signature) && c.core.every((i) => (uses.get(i.id) ?? 0) < weeklyCap(i.category)),
    );
    const fresh = valid.filter((c) => shoeUses(c) < FOOTWEAR_SOFT_MAX);
    const pool = fresh.length > 0 ? fresh : valid;
    const ranked = pool
      .map((c) => ({ c, s: adjusted(c) }))
      .sort((a, b) => b.s - a.s || cmp(a.c.signature, b.c.signature) || cmp(a.c.footwear.id, b.c.footwear.id))
      .map((r) => r.c);
    // Distinct cores first; shoe variants of a listed core only fill remaining slots.
    const seen = new Set<string>();
    const distinct = ranked.filter((c) => !seen.has(c.signature) && seen.add(c.signature));
    const variants = ranked.filter((c) => !distinct.includes(c));
    const alternatives = [...distinct, ...variants].slice(0, input.maxAlternatives ?? MAX_ALTERNATIVES);
    const pick = alternatives[0] ?? null;
    if (pick) {
      signatures.add(pick.signature);
      for (const item of pick.core) uses.set(item.id, (uses.get(item.id) ?? 0) + 1);
      footwearUses.set(pick.footwear.id, shoeUses(pick) + 1);
      if (pick.recipe && pick.recipe !== 'free') recipeUses.set(pick.recipe, (recipeUses.get(pick.recipe) ?? 0) + 1);
      if (pick.bag) bagUses.set(pick.bag.id, (bagUses.get(pick.bag.id) ?? 0) + 1);
      if (pick.outerwear) outerwearUses.set(pick.outerwear.id, (outerwearUses.get(pick.outerwear.id) ?? 0) + 1);
    }
    results.set(date, { date, pick, alternatives });
  }

  return input.dates.map((date) => results.get(date)!);
}
