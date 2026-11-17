/**
 * Gem proposes a direction for one planned day before styling it: a short,
 * warm message like a friend texting, grounded in wardrobe pieces that already
 * pass the day's rules (weather, formality), so it never suggests something
 * the planner would refuse. The model call is injected; a failure falls back
 * to a scripted line.
 */
import { buildDayRequirement } from '../stylist/dayRequirements';
import { toEngineItems, CORE_CATEGORIES, inBand, type EngineItem } from '../stylist/engine/engineItem';
import { footwearWarmthBand, formalityOverlaps } from '../stylist/engine/hardRules';
import type { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import { STYLIST_LEVEL_LABELS } from '../wardrobe/wardrobeItemDetails';
import { dayLabel, occasionWords, type DayContextSession } from './dayPlanningContext';

export interface DayWeather {
  tempHighF: number;
  tempLowF: number;
  chanceOfRain: number;
  condition: string;
}

export interface DayDirectionArgs {
  session: DayContextSession;
  wardrobeItems: SavedWardrobeItem[];
  userGender: 'male' | 'female' | null;
  weather: DayWeather | null;
}

export type DayDirectionGenerate = (
  prompt: string,
  schema: Record<string, unknown>,
) => Promise<{ message?: unknown; pieces?: unknown }>;

export const DAY_DIRECTION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    message: { type: 'string' },
    pieces: { type: 'array', items: { type: 'string' } },
  },
  required: ['message', 'pieces'],
};

/** Gem's direction: the message, and the wardrobe ids of the pieces it names. */
export interface DayDirection {
  message: string;
  itemIds: string[];
}

/** Pieces listed to the model, at most. */
const MAX_PIECES = 45;
const MAX_MESSAGE = 420;

/** Pieces that pass the day's warmth and formality rules, clothes first. */
function suitablePieces(args: DayDirectionArgs): EngineItem[] {
  const req = buildDayRequirement(args.session.context, args.session.date, args.weather);
  const near: [number, number] = [req.formality[0] - 1, req.formality[1] + 1];
  return toEngineItems(args.wardrobeItems, args.userGender).filter(item => {
    if (CORE_CATEGORIES.has(item.category)) return inBand(item.attrs.warmth, req.warmth) && formalityOverlaps(item.attrs, req.formality);
    if (item.category === 'footwear') return inBand(item.attrs.warmth, footwearWarmthBand(req.warmth)) && formalityOverlaps(item.attrs, req.formality);
    if (item.category === 'outerwear') return item.attrs.warmth >= req.warmth[0] && formalityOverlaps(item.attrs, near);
    return item.category === 'accessories' && formalityOverlaps(item.attrs, near);
  });
}

/** The pieces listed to the model, in order; "P1" is the first. */
const listedPieces = (args: DayDirectionArgs): EngineItem[] => suitablePieces(args).slice(0, MAX_PIECES);

export function buildDayDirectionPrompt(args: DayDirectionArgs): string {
  const { session, weather } = args;
  const req = buildDayRequirement(session.context, session.date, weather);
  const pieces = listedPieces(args);
  const weatherLine = weather
    ? `Weather: around ${Math.round((weather.tempHighF + weather.tempLowF) / 2)}°F, ${weather.condition.toLowerCase()}${req.outerwearRequired ? '; they will need a coat or jacket' : ''}.`
    : 'Weather: unknown.';
  const lines = [
    'You are Gem, the user’s personal stylist and friend.',
    `They are planning ${dayLabel(session.date)}: ${occasionWords(session)}.`,
    session.vibe ? `The vibe they want: ${session.vibe}.` : '',
    session.note ? `What they said: "${session.note}".` : '',
    weatherLine,
    '',
    'Reply like a stylish friend texting back: first react to what they are doing (excited for a date, reassuring for an interview, warm about meeting the in-laws), then suggest the outfit idea.',
    'The idea is a complete outfit from the list below: a dress, jumpsuit or set, or a top with bottoms; plus shoes; plus a coat or jacket if they will need one; a bag if you like.',
    'In the message, name the main piece and one or two others with short everyday nouns ("your satin midi", "the knee boots"), never full product names or brands.',
    'In "pieces", give the refs (like "P3") of every piece in the outfit, exactly as listed. The outfit will be built from these pieces, so the message must match them.',
    'Think like a stylist before you answer: every piece must match the dressiness of the occasion (no casual bomber or sneakers with a dressy look), the colours must work together, and in the cold the layer should suit the outfit.',
    `Call the day "${dayLabel(session.date).split(',')[0]}", never "tonight" or "today".`,
    'Two or three short sentences in total, then ask if they like the idea, in your own words. Sound natural and specific: do not repeat their vibe words back, and never use stock phrases like "pop of colour", "elevate", "let\'s go for" or "does that sound good". No emojis, no lists.',
    '',
    'Their pieces that suit the day (category, colour, dressiness, warmth):',
    ...(pieces.length
      ? pieces.map((p, n) => {
          const facts = [
            p.category,
            p.attrs.colorFamily,
            STYLIST_LEVEL_LABELS.formality[p.attrs.formality - 1]?.toLowerCase(),
            STYLIST_LEVEL_LABELS.warmth[p.attrs.warmth - 1]?.toLowerCase(),
          ].filter(Boolean);
          return `P${n + 1}. ${p.name} (${facts.join(', ')})${p.details ? `: ${p.details.slice(0, 90)}` : ''}`;
        })
      : ['- (none listed; keep the suggestion general)']),
  ];
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
}

/** One short message ending in a question; null when empty or too long. */
export function cleanDirection(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text || text.length > MAX_MESSAGE) return null;
  return /\?$/.test(text) ? text : `${text} Sound good?`;
}

function fallbackDirection(session: DayContextSession): string {
  const vibe = session.vibe ? `something ${session.vibe.split(',')[0]}` : 'something that feels right';
  return `Love it. I’m thinking ${vibe} for ${occasionWords(session)}, dressed for the weather. Sound good?`;
}

const defaultGenerate: DayDirectionGenerate = async (prompt, schema) => {
  const { GeminiService } = require('../../services/ai/base/GeminiService') as typeof import('../../services/ai/base/GeminiService');
  return new GeminiService('planner').generateStructuredSingleTurn<{ message?: unknown }>(
    prompt,
    schema,
    'You are Gem, a warm personal stylist inside Glook. Reply with JSON only.',
    // Thinking counts against the output cap: 512 to think, the rest for the reply.
    1400,
    { thinkingConfig: { thinkingBudget: 512 } },
  );
};

/** Gem's proposed direction for the day, with the pieces it names; never throws. */
export async function proposeDayDirection(
  args: DayDirectionArgs,
  generate: DayDirectionGenerate = defaultGenerate,
): Promise<DayDirection> {
  const fallback = { message: fallbackDirection(args.session), itemIds: [] };
  try {
    const pieces = listedPieces(args);
    const response = await generate(buildDayDirectionPrompt(args), DAY_DIRECTION_SCHEMA);
    const message = cleanDirection(response?.message);
    if (!message) return fallback;
    const refs = Array.isArray(response?.pieces) ? response.pieces : [];
    const itemIds = [...new Set(refs
      .map(ref => /^P(\d+)$/i.exec(String(ref).trim()))
      .map(m => (m ? pieces[Number(m[1]) - 1]?.id : undefined))
      .filter((id): id is string => Boolean(id)))];
    return { message, itemIds };
  } catch {
    return fallback;
  }
}

/**
 * Plans the agreed day: built around every agreed piece if possible, else
 * around the main (core) piece, else freely. Returns the day and the agreed
 * pieces that did not make it, so the reply can say so honestly.
 */
export async function planAgreedDay<T extends { outfit: { items: Array<{ id: string; wardrobeItemId?: string }> } }>(args: {
  agreedIds: string[];
  coreIds: string[];
  plan: (mustIncludeItemIds: string[]) => Promise<T>;
}): Promise<{ day: T; missingIds: string[] }> {
  const attempts = [args.agreedIds, args.coreIds, []]
    .filter((ids, i, all) => all.findIndex(other => other.join('|') === ids.join('|')) === i);
  let day: T | null = null;
  for (const must of attempts) {
    day = await args.plan(must);
    const got = new Set(day.outfit.items.map(i => i.wardrobeItemId ?? i.id));
    if (day.outfit.items.length > 0 && must.every(id => got.has(id))) break;
  }
  const got = new Set(day!.outfit.items.map(i => i.wardrobeItemId ?? i.id));
  return { day: day!, missingIds: args.agreedIds.filter(id => !got.has(id)) };
}
