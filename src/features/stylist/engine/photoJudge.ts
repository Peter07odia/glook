/**
 * Photo judge: the model looks at the item photos of a day's top candidates
 * and chooses among them as a stylist would. It only chooses among outfits the
 * engine already validated (hard rules, gender, ownership); rotation is
 * re-checked by applyChoices. Any failure returns null so the engine pick and
 * its templated rationale stand. The model call and image loading are
 * injected. Pure apart from them; no runtime services.
 */
import { STYLIST_LEVEL_LABELS } from '../../wardrobe/wardrobeItemDetails';
import type { DayRequirement } from '../types';
import type { Candidate } from './candidates';
import { createWeekRotation, type ChooserChoice, type PreservedRotation } from './chooser';
import type { EngineItem } from './engineItem';
import { nounOf } from './styleRules';
import type { WeekAssignment } from './weekAssign';

export interface InlineImage {
  data: string;
  mimeType: string;
}

export type JudgePart = { text: string } | { inlineData: InlineImage };

/** One structured model call over text and image parts. */
export type JudgeGenerate = (parts: JudgePart[], schema: Record<string, unknown>) => Promise<unknown>;

export interface PhotoJudge {
  generate: JudgeGenerate;
  /** A small inline image for a URL; null when it cannot be loaded. */
  loadImage: (url: string) => Promise<InlineImage | null>;
  /** Per call; default 15s. */
  timeoutMs?: number;
  /** Unused by the week plan, which judges days in order so each sees the days before it. */
  concurrency?: number;
}

export interface JudgeContext {
  userGender: 'male' | 'female' | null;
  preferenceText?: string | null;
  /** Shoe and bag names already worn on other days this week (one entry per day). */
  alreadyUsed?: { shoes: string[]; bags: string[] };
  /** Option batches per day: 2 for the week (one retry when all are rejected), 1 for a single day. */
  maxBatches?: number;
  /** Called just before the judge starts on a day of the week plan. */
  onDayStart?: (date: string) => void;
}

/** Options shown per call (A-E). */
export const JUDGE_OPTIONS = 5;
/** Candidates a day offers the judge: one call, and one retry when every option is rejected. */
export const JUDGE_ALTERNATIVES = JUDGE_OPTIONS * 2;
export const JUDGE_MAX_IMAGES = 24;
/** Base64 characters of photos per call; photos stop once the total would pass it. */
export const JUDGE_MAX_PAYLOAD_CHARS = 4_000_000;
export const JUDGE_TIMEOUT_MS = 15_000;
export const JUDGE_CONCURRENCY = 3;
const MAX_NOTE = 220;
const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

export const PHOTO_JUDGE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    choice: { type: 'string', enum: [...LETTERS], nullable: true },
    rejected: {
      type: 'array',
      items: {
        type: 'object',
        properties: { option: { type: 'string' }, reason: { type: 'string' } },
        required: ['option', 'reason'],
      },
    },
    note: { type: 'string' },
    name: { type: 'string' },
  },
  required: ['choice', 'rejected', 'note'],
};

const ROLE: Record<string, string> = {
  tops: 'top',
  bottoms: 'bottoms',
  dresses: 'dress',
  outfit_set: 'set',
  footwear: 'shoes',
  outerwear: 'outer layer',
  accessories: 'bag',
};

const piecesOf = (c: Candidate): EngineItem[] => [
  ...c.core,
  c.footwear,
  ...(c.outerwear ? [c.outerwear] : []),
  ...(c.bag ? [c.bag] : []),
];

/** Photo order when the cap bites: every core piece first, then shoes, layers and bags. */
const PRIORITY: Record<string, number> = { tops: 0, bottoms: 0, dresses: 0, outfit_set: 0, footwear: 1, outerwear: 2, accessories: 3 };

const bandLabel = ([lo, hi]: readonly [number, number]): string => {
  const labels = STYLIST_LEVEL_LABELS.formality;
  return lo === hi ? labels[lo - 1] : `${labels[lo - 1]} to ${labels[hi - 1]}`;
};

/** The judge prompt sections, in order. Exported for tests and the report. */
export function judgePromptText(
  options: Candidate[],
  req: DayRequirement,
  ctx: JudgeContext,
  photoIds: ReadonlyMap<string, string>,
): string {
  const day = [`Day: ${req.label}`, `Dress code: ${bandLabel(req.formality)}`];
  if (req.look) day.push(`Desired look: ${req.look}`);
  if (req.modest) day.push('Modest coverage');
  if (req.comfortFirst) day.push('Comfort first');
  const lines = [
    'You are Gem, a personal stylist. Look at the photos and choose the one outfit you would actually send the user out in today.',
    '',
    day.join(' | '),
  ];
  if (ctx.userGender) lines.push(`The user's gender: ${ctx.userGender}.`);
  if (ctx.preferenceText && ctx.preferenceText.trim()) lines.push(`User preferences: ${ctx.preferenceText.trim()}`);
  const used = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
    return [...counts].map(([n, c]) => (c > 1 ? `${n} (${c} days)` : n)).join(', ');
  };
  const usedShoes = used(ctx.alreadyUsed?.shoes ?? []);
  const usedBags = used(ctx.alreadyUsed?.bags ?? []);
  if (usedShoes || usedBags) {
    const parts = [usedShoes ? `shoes: ${usedShoes}` : '', usedBags ? `bags: ${usedBags}` : ''].filter(Boolean);
    lines.push(
      `Already planned on other days this week: ${parts.join('; ')}.`,
      'Between options that work equally well, prefer fewer repeats of these, but never reject an option only because a piece repeats; the week already limits repeats.',
    );
  }
  lines.push('', 'Options (each piece is tagged with its photo id; trust the photo over the text when they disagree):');
  options.forEach((c, n) => {
    const pieces = piecesOf(c).map(i => {
      const photo = photoIds.get(i.id);
      return `${ROLE[i.category] ?? i.category}: ${i.name}${photo ? ` [${photo}]` : ' [no photo]'}`;
    });
    lines.push(`Option ${LETTERS[n]}: ${pieces.join('; ')}`);
  });
  lines.push(
    '',
    'Reject an option when any of these is true:',
    '- Mood clash: sporty or street pieces with tailored, glam or romantic pieces (a graphic tee or sporty crop top with a suit or heeled boots).',
    '- Print clash: logos and monograms count as prints; two prints clash unless they are deliberately matched.',
    '- Colour clash: colours that fight each other, or a colour named in the text that the photo contradicts.',
    '- Proportion clash: shapes that fight, or a jacket worn over a set that already has its own jacket.',
    '- Wrong for the day: it does not suit the occasion or dress code above.',
    '',
    'A coat or jacket is optional unless the day needs one for cold or rain; never choose an option only because it has a coat.',
    '',
    'Return JSON:',
    '- choice: the letter of the best option that survives, or null when every option should be rejected.',
    '- rejected: each rejected option letter with a short reason.',
    '- name: a 2-3 word title for the chosen look (e.g. "Sharp layers"), no brands. Empty when choice is null.',
    '- note: one plain sentence to the user about why the chosen outfit works, using short item nouns (the tee, the loafers), never full product names or brands. Empty when choice is null.',
  );
  return lines.join('\n');
}

/**
 * The parts for one judge call: the prompt, then each photo labelled with its
 * item. Each item's photo is loaded once; at most 24 photos.
 */
export async function buildJudgeParts(
  options: Candidate[],
  req: DayRequirement,
  ctx: JudgeContext,
  loadImage: PhotoJudge['loadImage'],
): Promise<JudgePart[]> {
  const unique = new Map<string, EngineItem>();
  for (const c of options) for (const i of piecesOf(c)) if (!unique.has(i.id)) unique.set(i.id, i);
  const withPhoto = [...unique.values()]
    .filter(i => !!i.image)
    .sort((a, b) => (PRIORITY[a.category] ?? 4) - (PRIORITY[b.category] ?? 4))
    .slice(0, JUDGE_MAX_IMAGES);
  const loaded = await Promise.all(
    withPhoto.map(async i => {
      try {
        return { item: i, image: await loadImage(i.image!) };
      } catch {
        return { item: i, image: null };
      }
    }),
  );
  // Photos stop once the payload budget would be passed.
  const photos: Array<{ item: EngineItem; image: InlineImage }> = [];
  let total = 0;
  for (const p of loaded) {
    if (!p.image) continue;
    if (total + p.image.data.length > JUDGE_MAX_PAYLOAD_CHARS) break;
    total += p.image.data.length;
    photos.push({ item: p.item, image: p.image });
  }
  const photoIds = new Map(photos.map((p, n) => [p.item.id, `P${n + 1}`]));
  const parts: JudgePart[] = [{ text: judgePromptText(options, req, ctx, photoIds) }];
  for (const { item, image } of photos) {
    parts.push({ text: `Photo ${photoIds.get(item.id)}: the ${nounOf(item)} (${item.name})` });
    parts.push({ inlineData: image });
  }
  return parts;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let id: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    id = setTimeout(() => reject(new Error('Photo judge took too long.')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (id) clearTimeout(id);
  });
}

/** The first sentence, trimmed; empty when there is none that fits. */
function cleanNote(raw: string): string {
  const text = raw.trim().replace(/\s+/g, ' ');
  const end = text.search(/[.!?](\s|$)/);
  const sentence = (end >= 0 ? text.slice(0, end + 1) : text).trim();
  return sentence.length <= MAX_NOTE ? sentence : '';
}

type Verdict =
  | { kind: 'chose'; index: number; note: string; name: string; rejected: number[] }
  | { kind: 'rejected'; rejected: number[] }
  | { kind: 'failed' };

/** "A", " a ", "Option A" -> 0; anything else -> -1. */
function letterIndex(value: unknown): number {
  if (typeof value !== 'string') return -1;
  const m = /^(?:OPTION\s+)?([A-E])$/.exec(value.trim().toUpperCase());
  return m ? LETTERS.indexOf(m[1] as (typeof LETTERS)[number]) : -1;
}

async function judgeOnce(options: Candidate[], req: DayRequirement, ctx: JudgeContext, judge: PhotoJudge): Promise<Verdict> {
  try {
    const run = async () => judge.generate(await buildJudgeParts(options, req, ctx, judge.loadImage), PHOTO_JUDGE_SCHEMA);
    const response = await withTimeout(run(), judge.timeoutMs ?? JUDGE_TIMEOUT_MS);
    if (!response || typeof response !== 'object' || Array.isArray(response)) return { kind: 'failed' };
    const { choice, note, name } = response as { choice?: unknown; note?: unknown; name?: unknown };
    const list = (response as { rejected?: unknown }).rejected;
    const rejected = (Array.isArray(list) ? list : [])
      .map(r => letterIndex((r as { option?: unknown } | null)?.option))
      .filter(i => i >= 0 && i < options.length);
    if (choice === null) return { kind: 'rejected', rejected };
    const index = letterIndex(choice);
    if (index < 0 || index >= options.length) return { kind: 'failed' };
    return {
      kind: 'chose',
      index,
      note: typeof note === 'string' ? cleanNote(note) : '',
      name: cleanName(name),
      rejected: rejected.filter(i => i !== index),
    };
  } catch {
    return { kind: 'failed' };
  }
}

/**
 * Judges one day's candidates (best first). Returns the 0-based index of the
 * chosen candidate with its note and name, or null when the engine pick should
 * stand (fewer than two options, or a failed call). When every batch rejects
 * every option, the candidate rejected least often wins, ties in engine order.
 */
export async function judgeDay(
  candidates: Candidate[],
  req: DayRequirement,
  ctx: JudgeContext,
  judge: PhotoJudge,
): Promise<{ index: number; note: string; name: string; rejected: number[] } | null> {
  if (candidates.length < 2) return null;
  const batches = Math.max(1, ctx.maxBatches ?? JUDGE_ALTERNATIVES / JUDGE_OPTIONS);
  const rejections = new Map<number, number>();
  let shown = 0;
  for (let offset = 0; offset < batches * JUDGE_OPTIONS && offset < candidates.length; offset += JUDGE_OPTIONS) {
    const options = candidates.slice(offset, offset + JUDGE_OPTIONS);
    const verdict = await judgeOnce(options, req, ctx, judge);
    if (verdict.kind === 'chose') {
      // Rejections from earlier batches carry over, so a fallback avoids them too.
      const earlier = [...rejections.keys()];
      return {
        index: offset + verdict.index,
        note: verdict.note,
        name: verdict.name,
        rejected: [...earlier, ...verdict.rejected.map(i => offset + i)],
      };
    }
    if (verdict.kind === 'failed') return null;
    for (const i of verdict.rejected) rejections.set(offset + i, (rejections.get(offset + i) ?? 0) + 1);
    shown = offset + options.length;
  }
  let best = 0;
  for (let i = 1; i < shown; i += 1) if ((rejections.get(i) ?? 0) < (rejections.get(best) ?? 0)) best = i;
  return { index: best, note: '', name: '', rejected: [] };
}

/**
 * Judges every day that has a pick, in date order. Each day is shown only the
 * options the week can still take given the days already chosen (rotation
 * caps on items, shoes, bags and layers), so every choice the judge makes is
 * kept. Returns chooser choices (1-based into each day's alternatives) for
 * applyChoices. Days the judge leaves alone are absent.
 */
export async function judgeWeek(
  assignments: WeekAssignment[],
  requirements: Record<string, DayRequirement>,
  ctx: JudgeContext,
  judge: PhotoJudge,
  preserved?: PreservedRotation,
): Promise<Record<string, ChooserChoice>> {
  const week = createWeekRotation(assignments, preserved);
  const days = assignments
    .filter(a => a.pick && a.alternatives.length > 1)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Each photo is fetched once per plan, however many days show it.
  const cache = new Map<string, Promise<InlineImage | null>>();
  const cached: PhotoJudge = {
    ...judge,
    loadImage: url => {
      if (!cache.has(url)) cache.set(url, judge.loadImage(url).catch(() => null));
      return cache.get(url)!;
    },
  };
  /** Shoes and bags the other days hold now (chosen days, else engine picks), plus saved days. */
  const usedElsewhere = (date: string) => {
    const shoes = [...(ctx.alreadyUsed?.shoes ?? [])];
    const bags = [...(ctx.alreadyUsed?.bags ?? [])];
    for (const a of assignments) {
      const pick = a.date === date ? null : week.pickOf(a.date);
      if (!pick) continue;
      shoes.push(pick.footwear.name);
      if (pick.bag) bags.push(pick.bag.name);
    }
    return { shoes, bags };
  };
  const out: Record<string, ChooserChoice> = {};
  for (const a of days) {
    const open = a.alternatives.map((c, i) => ({ c, i })).filter(({ c }) => week.valid(c, a.date));
    if (open.length < 2) continue;
    ctx.onDayStart?.(a.date);
    const v = await judgeDay(open.map(o => o.c), requirements[a.date], { ...ctx, alreadyUsed: usedElsewhere(a.date) }, cached);
    if (!v) continue;
    week.set(a.date, open[v.index].c);
    out[a.date] = {
      date: a.date,
      choice: open[v.index].i + 1,
      name: v.name,
      rationale: v.note,
      rejected: v.rejected.map(k => open[k].i + 1),
    };
  }
  return out;
}

/** A short look title from the model; empty when missing or too long. */
function cleanName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const name = value.replace(/["\n]/g, '').trim();
  return name && name.split(/\s+/).length <= 5 ? name : '';
}
