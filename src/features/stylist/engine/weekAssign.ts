/**
 * Week assignment: scarcest day first, each day takes the valid candidate with
 * the best variety-adjusted score. Rotation (a core item at most maxUses times,
 * no repeated core signature) is a hard rule; footwear and core repeats are
 * soft penalties, and a pair already worn twice is dropped whenever any other
 * valid candidate exists. Alternatives list distinct cores first. Pure; no
 * runtime services.
 */
import type { Candidate } from './candidates';

export interface WeekAssignment {
  date: string;
  pick: Candidate | null;
  alternatives: Candidate[];
}

const MAX_ALTERNATIVES = 3;
const FOOTWEAR_REPEAT_PENALTY = 15;
const CORE_REPEAT_PENALTY = 10;
const FOOTWEAR_SOFT_MAX = 2;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function assignWeek(input: {
  dates: string[];
  candidatesByDate: Record<string, Candidate[]>;
  preservedUse?: Record<string, number>;
  preservedSignatures?: string[];
  /** Footwear uses on saved days, by footwear id. */
  preservedFootwearUse?: Record<string, number>;
  maxUses?: number;
}): WeekAssignment[] {
  const maxUses = input.maxUses ?? 2;
  const uses = new Map<string, number>(Object.entries(input.preservedUse ?? {}));
  const footwearUses = new Map<string, number>(Object.entries(input.preservedFootwearUse ?? {}));
  const signatures = new Set<string>(input.preservedSignatures ?? []);
  const results = new Map<string, WeekAssignment>();

  /** Scarcity is the number of distinct cores a day can wear; shoe variants do not add options. */
  const count = (d: string) => new Set((input.candidatesByDate[d] ?? []).map((c) => c.signature)).size;
  const order = input.dates
    .map((date, index) => ({ date, index }))
    .sort((a, b) => count(a.date) - count(b.date) || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.index - b.index));

  const shoeUses = (c: Candidate) => footwearUses.get(c.footwear.id) ?? 0;
  const adjusted = (c: Candidate) =>
    c.score -
    FOOTWEAR_REPEAT_PENALTY * shoeUses(c) -
    CORE_REPEAT_PENALTY * c.core.reduce((sum, i) => sum + (uses.get(i.id) ?? 0), 0);

  for (const { date } of order) {
    const valid = (input.candidatesByDate[date] ?? []).filter(
      (c) => !signatures.has(c.signature) && c.core.every((i) => (uses.get(i.id) ?? 0) < maxUses),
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
    const alternatives = [...distinct, ...variants].slice(0, MAX_ALTERNATIVES);
    const pick = alternatives[0] ?? null;
    if (pick) {
      signatures.add(pick.signature);
      for (const item of pick.core) uses.set(item.id, (uses.get(item.id) ?? 0) + 1);
      footwearUses.set(pick.footwear.id, shoeUses(pick) + 1);
    }
    results.set(date, { date, pick, alternatives });
  }

  return input.dates.map((date) => results.get(date)!);
}
