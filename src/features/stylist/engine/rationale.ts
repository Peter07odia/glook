/** Templated rationale text used when the model supplies none. Pure. */
import type { DayRequirement } from '../types';
import type { GapReason } from './candidates';
import type { Outfit } from './engineItem';

/** A note with its own verb ("the tote repeats ...") joins with "and"; a fragment ("a quiet neutral look") with "; ". */
const CLAUSE_VERB = /\b(?:repeats?|echo(?:es)?|balances?|sits?|keeps?|carr(?:y|ies)|suits?|fits|matches|uses)\b/;
const isClause = (note: string) => CLAUSE_VERB.test(note);

export function templatedRationale(outfit: Outfit, req: DayRequirement, notes: string[]): string {
  const [first, second] = notes;
  const joined = second ? `${first}${isClause(second) ? ' and ' : '; '}${second}` : first;
  const lead = first ? `${req.label}: ${joined}.` : `${req.label}.`;
  // An optional layer on a mild day is styling, not warmth; its note says why it is there.
  return outfit.outerwear && req.outerwearRequired ? `${lead} Layered for the cold.` : lead;
}

export function gapRationale(gaps: GapReason[]): string {
  const reasons = gaps.length > 0 ? gaps.map(g => g.reason).join('; ') : 'no complete outfit';
  return `Your wardrobe has ${reasons} for this day. Add pieces or tap Find to complete it.`;
}
