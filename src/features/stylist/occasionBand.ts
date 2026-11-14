/**
 * Turns a free-text occasion (from chat) into a day requirement. Warmth,
 * outerwear and modesty come from buildDayRequirement; the formality band and
 * activity come from the keyword table below (the spec's formality bands).
 * Pure; no runtime services.
 */
import type { DailyWeatherSnapshot } from '../planner/types';
import { buildDayRequirement } from './dayRequirements';
import type { Activity, DayRequirement, Level } from './types';

type Band = [Level, Level];
type Forecast = Pick<DailyWeatherSnapshot, 'tempHighF' | 'tempLowF' | 'chanceOfRain' | 'condition'>;

export interface OccasionInput {
  occasion: string;
  /** YYYY-MM-DD */
  date: string;
  forecast: Forecast | null;
  /** Explicit dressiness band; wins over the keyword table. */
  dressiness?: [number, number];
  modest?: boolean;
  look?: string;
}

/** First match wins, so formal events beat activities and "workout" never reads as "work". */
const OCCASION_BANDS: Array<{ pattern: RegExp; band: Band; activity?: Activity }> = [
  { pattern: /\b(interview|presentation|wedding|formal|gala|black[- ]tie)/i, band: [4, 5] },
  { pattern: /\b(gym|workout|work out|yoga|hike|hiking)\b/i, band: [1, 1], activity: 'athletic' },
  { pattern: /\b(beach|pool|swim)/i, band: [1, 2], activity: 'swim' },
  { pattern: /\b(work(?!\s?out)|office|meeting|dinner|date|church|worship)/i, band: [3, 4] },
  { pattern: /\b(errand)/i, band: [2, 2] },
  { pattern: /\b(casual|weekend)/i, band: [2, 3] },
];

const DEFAULT_BAND: Band = [2, 3];
const LABEL_MAX = 40;

const toLevel = (n: number): Level => Math.min(5, Math.max(1, Math.round(n))) as Level;

function explicitBand(dressiness: [number, number] | undefined): Band | null {
  if (!dressiness || !Number.isFinite(dressiness[0]) || !Number.isFinite(dressiness[1])) return null;
  const a = toLevel(dressiness[0]);
  const b = toLevel(dressiness[1]);
  return a <= b ? [a, b] : [b, a];
}

function occasionLabel(occasion: string): string {
  const text = occasion.trim().replace(/\s+/g, ' ').slice(0, LABEL_MAX).trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Occasion';
}

export function occasionToRequirement(input: OccasionInput): DayRequirement {
  const base = buildDayRequirement(
    { noWork: true, events: [], travel: [], special: input.modest ? ['modest'] : [] },
    input.date,
    input.forecast,
  );
  const match = OCCASION_BANDS.find(row => row.pattern.test(input.occasion));
  const formality = explicitBand(input.dressiness) ?? match?.band ?? DEFAULT_BAND;
  // buildDayRequirement labels a non-work day "Day off[, NN°F]"; keep only the temperature.
  const temperature = base.label.includes(',') ? base.label.slice(base.label.indexOf(',')) : '';

  const requirement: DayRequirement = {
    ...base,
    formality: [...formality] as Band,
    activity: match?.activity ?? 'everyday',
    label: `${occasionLabel(input.occasion)}${temperature}`,
  };
  const look = input.look?.trim();
  if (look) requirement.look = look;
  return requirement;
}
