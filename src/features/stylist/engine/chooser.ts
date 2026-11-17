/**
 * Model chooser: the model picks among pre-validated outfits by number and
 * writes the name and rationale. The model never invents outfits; applyChoices
 * re-checks rotation so a choice cannot add a rotation violation to the week.
 * The model call is injected. Pure; no runtime services.
 */
import { STYLIST_LEVEL_LABELS } from '../../wardrobe/wardrobeItemDetails';
import type { DayRequirement } from '../types';
import type { Candidate } from './candidates';
import type { EngineItem } from './engineItem';
import { weeklyCap } from './rotation';
import { BAG_WEEKLY_MAX, FOOTWEAR_SOFT_MAX, OUTERWEAR_WEEKLY_MAX, type WeekAssignment } from './weekAssign';

export interface ChooserChoice {
  date: string;
  /** 1-based index into the day's alternatives. */
  choice: number;
  name: string;
  rationale: string;
  /** 1-based options the photo judge rejected (clashes); a fallback avoids them. */
  rejected?: number[];
}

export type ChooserGenerate = (prompt: string, schema: Record<string, unknown>) => Promise<{ days: ChooserChoice[] }>;

export interface ChooserInput {
  assignments: WeekAssignment[];
  requirements: Record<string, DayRequirement>;
  userGender: 'male' | 'female' | null;
  preferenceText?: string | null;
}

export const CHOOSER_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string' },
          choice: { type: 'integer' },
          name: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: ['date', 'choice', 'name', 'rationale'],
      },
    },
  },
  required: ['days'],
};

const MAX_NAME = 40;
const MAX_RATIONALE = 300;

const describeItem = (item: EngineItem): string => {
  const parts = [item.name, item.category];
  if (item.attrs.colorFamily) parts.push(String(item.attrs.colorFamily));
  const labels = STYLIST_LEVEL_LABELS.formality;
  const lo = item.attrs.formality;
  const hi = item.attrs.formalityMax ?? lo;
  const f = hi > lo ? `${labels[lo - 1]} to ${labels[hi - 1]}` : labels[lo - 1];
  const w = STYLIST_LEVEL_LABELS.warmth[item.attrs.warmth - 1];
  if (f) parts.push(f);
  if (w) parts.push(w);
  if (item.details) parts.push(`details: ${item.details}`);
  return parts.join(', ');
};

/** Style notes shown per option: the most specific two. */
const NOTES_PER_OPTION = 2;

const describeCandidate = (c: Candidate): string => {
  const pieces = [...c.core, c.footwear, ...(c.outerwear ? [c.outerwear] : []), ...(c.bag ? [c.bag] : [])]
    .map((i) => `[${describeItem(i)}]`)
    .join(' + ');
  const notes = c.notes.slice(0, NOTES_PER_OPTION);
  return notes.length ? `${pieces} (why it works: ${notes.join('; ')})` : pieces;
};

export function buildChooserPrompt(input: ChooserInput): string {
  const lines: string[] = [
    'You are a personal stylist. For each day below, choose the best outfit option by its number, considering the whole week together (variety, no repeated feel).',
    'For each chosen outfit give a 2-4 word outfit name and a 1-2 sentence rationale written to the user that mentions the occasion and why the pieces work together.',
    'Use each item\'s details to judge how the pieces coordinate (cut, fabric, neckline, length, shine).',
    'Ground each rationale in the "why it works" notes and the listed item details of the chosen option; do not invent other reasons.',
    'Choose only by option number. Never name an item that is not listed for that option.',
    'Return one entry per listed date, with the date, the option number as "choice", the "name" and the "rationale".',
  ];
  if (input.userGender) lines.push(`The user's gender: ${input.userGender}.`);
  if (input.preferenceText && input.preferenceText.trim()) lines.push(`User preferences: ${input.preferenceText.trim()}`);
  lines.push('');
  for (const a of input.assignments) {
    if (!a.pick || a.alternatives.length === 0) continue;
    const r = input.requirements[a.date];
    const head = [`Date: ${a.date}`];
    if (r?.label) head.push(`Occasion: ${r.label}`);
    if (r?.look) head.push(`Desired look: ${r.look}`);
    lines.push(head.join(' | '));
    a.alternatives.forEach((c, i) => lines.push(`  ${i + 1}. ${describeCandidate(c)}`));
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

function cleanRationale(text: string): string {
  if (text.length <= MAX_RATIONALE) return text;
  const head = text.slice(0, MAX_RATIONALE);
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (end >= 0) return head.slice(0, end + 1).trim();
  return /[.!?]$/.test(head) ? head.trim() : '';
}

export async function chooseAndExplain(
  input: ChooserInput,
  generate: ChooserGenerate,
): Promise<Record<string, ChooserChoice>> {
  // Nothing to choose (all days saved, uniform or gaps): skip the paid call.
  if (!input.assignments.some((a) => a.pick && a.alternatives.length > 0)) return {};
  try {
    const known = new Set(input.assignments.map((a) => a.date));
    const response = await generate(buildChooserPrompt(input), CHOOSER_RESPONSE_SCHEMA);
    if (!response || !Array.isArray(response.days)) return {};
    const out: Record<string, ChooserChoice> = {};
    for (const d of response.days) {
      if (!d || typeof d.date !== 'string' || !known.has(d.date)) continue;
      if (!Number.isInteger(d.choice)) continue;
      if (typeof d.name !== 'string' || typeof d.rationale !== 'string') continue;
      const name = d.name.trim();
      const rationale = d.rationale.trim();
      if (!name || !rationale) continue;
      out[d.date] = {
        date: d.date,
        choice: d.choice,
        name: name.length > MAX_NAME ? '' : name,
        rationale: cleanRationale(rationale),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export interface PreservedRotation {
  use: Record<string, number>;
  signatures: string[];
  /** Uses on saved days, by item id. */
  footwearUse?: Record<string, number>;
  bagUse?: Record<string, number>;
  outerwearUse?: Record<string, number>;
}

/** The week's rotation state: which candidate each day holds, and whether a swap is allowed. */
export interface WeekRotation {
  /** True when giving the day this candidate adds no rotation violation the week does not already have. */
  valid(candidate: Candidate, date: string): boolean;
  /** Gives the day this candidate. */
  set(date: string, candidate: Candidate): void;
  /** The candidate the day holds now. */
  pickOf(date: string): Candidate | null;
}

/**
 * Rotation over the week's current picks (engine picks to start with): core
 * caps, repeated core signatures, shoes over FOOTWEAR_SOFT_MAX, bags or outer
 * layers over their weekly max. Saved days may already break rotation; that
 * must not block an otherwise harmless choice.
 */
export function createWeekRotation(assignments: WeekAssignment[], preserved?: PreservedRotation): WeekRotation {
  const current = new Map<string, Candidate | null>(assignments.map((a) => [a.date, a.pick]));
  /** Weekly cap per core id, from the categories of every offered option. */
  const caps = new Map<string, number>();
  for (const a of assignments) {
    for (const c of a.alternatives) for (const i of c.core) caps.set(i.id, weeklyCap(i.category));
    if (a.pick) for (const i of a.pick.core) caps.set(i.id, weeklyCap(i.category));
  }
  /** Items seen only on saved days keep the strictest cap. */
  const capOf = (id: string) => caps.get(id) ?? 2;

  /**
   * Rotation excess per key: core-item uses over the category cap, repeats of
   * a core signature, and shoe, bag and outer-layer uses over their weekly max.
   */
  const excessOf = (date: string, swap: Candidate | null): Map<string, number> => {
    const uses = new Map<string, number>(Object.entries(preserved?.use ?? {}));
    const shoes = new Map<string, number>(Object.entries(preserved?.footwearUse ?? {}));
    const bags = new Map<string, number>(Object.entries(preserved?.bagUse ?? {}));
    const layers = new Map<string, number>(Object.entries(preserved?.outerwearUse ?? {}));
    const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
    const sigs = new Map<string, number>();
    for (const s of preserved?.signatures ?? []) sigs.set(s, (sigs.get(s) ?? 0) + 1);
    for (const [d, p] of current) {
      const c = d === date ? swap : p;
      if (!c) continue;
      sigs.set(c.signature, (sigs.get(c.signature) ?? 0) + 1);
      for (const i of c.core) bump(uses, i.id);
      bump(shoes, c.footwear.id);
      if (c.bag) bump(bags, c.bag.id);
      if (c.outerwear) bump(layers, c.outerwear.id);
    }
    const excess = new Map<string, number>();
    for (const [id, n] of uses) if (n > capOf(id)) excess.set(`use:${id}`, n - capOf(id));
    for (const [s, n] of sigs) if (n > 1) excess.set(`sig:${s}`, n - 1);
    const over = (prefix: string, m: Map<string, number>, max: number) => {
      for (const [id, n] of m) if (n > max) excess.set(`${prefix}:${id}`, n - max);
    };
    over('shoe', shoes, FOOTWEAR_SOFT_MAX);
    over('bag', bags, BAG_WEEKLY_MAX);
    over('layer', layers, OUTERWEAR_WEEKLY_MAX);
    return excess;
  };

  // Valid = applying the choice adds no rotation violation the current week does
  // not already have. Saved days may already break rotation; that must not block
  // an otherwise harmless choice.
  const valid = (candidate: Candidate, date: string): boolean => {
    const pick = current.get(date) ?? null;
    if (pick && pick.signature === candidate.signature) return true;
    const before = excessOf(date, pick);
    const after = excessOf(date, candidate);
    return [...after].every(([key, n]) => n <= (before.get(key) ?? 0));
  };

  return {
    valid,
    set: (date, candidate) => {
      current.set(date, candidate);
    },
    pickOf: date => current.get(date) ?? null,
  };
}

/**
 * Applies model choices in date order. A choice is valid when it adds no
 * rotation violation the week does not already have: core caps, repeated core
 * signatures, shoes over FOOTWEAR_SOFT_MAX, bags or outer layers over their
 * weekly max. An invalid choice falls back to a valid alternative the judge did
 * not reject, else the next valid one after it (without the model's name and
 * note, which described the refused look), else the engine pick stands.
 */
export function applyChoices(
  assignments: WeekAssignment[],
  choices: Record<string, ChooserChoice>,
  preserved?: PreservedRotation,
): Array<{ date: string; pick: Candidate | null; name?: string; rationale?: string }> {
  const rotation = createWeekRotation(assignments, preserved);
  const valid = (candidate: Candidate, date: string) => rotation.valid(candidate, date);
  const accepted = new Map<string, { name?: string; rationale?: string }>();
  const ordered = [...assignments].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const a of ordered) {
    const ch = choices[a.date];
    if (!ch || !Number.isInteger(ch.choice) || ch.choice < 1 || ch.choice > a.alternatives.length) continue;
    const candidate = a.alternatives[ch.choice - 1];
    if (valid(candidate, a.date)) {
      rotation.set(a.date, candidate);
      accepted.set(a.date, {
        ...(ch.name ? { name: ch.name } : {}),
        ...(ch.rationale ? { rationale: ch.rationale } : {}),
      });
      continue;
    }
    // The next valid option after the choice that the judge did not reject (then
    // those before it), else the next valid one after it; its own templated
    // rationale applies.
    const rejected = new Set(ch.rejected ?? []);
    const order = [...a.alternatives.keys()].filter(i => i + 1 !== ch.choice);
    const afterFirst = [...order.filter(i => i >= ch.choice), ...order.filter(i => i < ch.choice)];
    const unrejected = afterFirst.find(i => !rejected.has(i + 1) && valid(a.alternatives[i], a.date));
    const fallback =
      (unrejected !== undefined ? a.alternatives[unrejected] : undefined) ??
      a.alternatives.slice(ch.choice).find(c => valid(c, a.date));
    if (fallback) rotation.set(a.date, fallback);
  }

  return assignments.map((a) => ({ date: a.date, pick: rotation.pickOf(a.date), ...(accepted.get(a.date) ?? {}) }));
}
