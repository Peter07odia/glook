import type { Candidate } from './candidates';

export interface WeekAssignment {
  date: string;
  pick: Candidate | null;
  alternatives: Candidate[];
}

const MAX_ALTERNATIVES = 3;

export function assignWeek(input: {
  dates: string[];
  candidatesByDate: Record<string, Candidate[]>;
  preservedUse?: Record<string, number>;
  preservedSignatures?: string[];
  maxUses?: number;
}): WeekAssignment[] {
  const maxUses = input.maxUses ?? 2;
  const uses = new Map<string, number>(Object.entries(input.preservedUse ?? {}));
  const signatures = new Set<string>(input.preservedSignatures ?? []);
  const results = new Map<string, WeekAssignment>();

  const count = (d: string) => (input.candidatesByDate[d] ?? []).length;
  const order = input.dates
    .map((date, index) => ({ date, index }))
    .sort((a, b) => count(a.date) - count(b.date) || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.index - b.index));

  for (const { date } of order) {
    const valid = (input.candidatesByDate[date] ?? []).filter(
      (c) => !signatures.has(c.signature) && c.core.every((i) => (uses.get(i.id) ?? 0) < maxUses),
    );
    const alternatives = valid.slice(0, MAX_ALTERNATIVES);
    const pick = alternatives[0] ?? null;
    if (pick) {
      signatures.add(pick.signature);
      for (const item of pick.core) uses.set(item.id, (uses.get(item.id) ?? 0) + 1);
    }
    results.set(date, { date, pick, alternatives });
  }

  return input.dates.map((date) => results.get(date)!);
}
