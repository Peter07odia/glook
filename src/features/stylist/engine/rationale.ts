/** Templated rationale text used when the model supplies none. Pure. */
import type { DayRequirement } from '../types';
import type { GapReason } from './candidates';
import type { Outfit } from './engineItem';

export function templatedRationale(outfit: Outfit, req: DayRequirement, notes: string[]): string {
  const lead = notes.length > 0 ? `${req.label}: ${notes.slice(0, 2).join(' and ')}.` : `${req.label}.`;
  // An optional layer on a mild day is styling, not warmth; its note says why it is there.
  return outfit.outerwear && req.outerwearRequired ? `${lead} Layered for the cold.` : lead;
}

export function gapRationale(gaps: GapReason[]): string {
  const reasons = gaps.length > 0 ? gaps.map(g => g.reason).join('; ') : 'no complete outfit';
  return `Your wardrobe has ${reasons} for this day. Add pieces or tap Find to complete it.`;
}
