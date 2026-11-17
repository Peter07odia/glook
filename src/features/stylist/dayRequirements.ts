import type {
  DailyWeatherSnapshot,
  WeekdayKey,
  WeeklyDressCode,
  WeeklyEventType,
  WeeklyPlanningContext,
  WeeklyTravelType,
} from '../planner/types';
import type { Activity, DayRequirement, Level } from './types';

type Band = [Level, Level];
type DayWeather = Pick<DailyWeatherSnapshot, 'tempHighF' | 'tempLowF' | 'chanceOfRain' | 'condition'>;

/** Formality bands copied from the spec's "Day requirements" table. */
const NON_WORK_BAND: Band = [2, 3];

const FORMALITY_BY_DRESS_CODE: Record<WeeklyDressCode, Band> = {
  casual: [2, 3],
  'smart-casual': [3, 3],
  'business-casual': [3, 4],
  'business-professional': [4, 5],
  formal: [5, 5],
  uniform: [2, 3],
  'surprise-me': [2, 4],
};

const FORMALITY_BY_EVENT: Record<WeeklyEventType, Band> = {
  meeting: [3, 4],
  dinner: [3, 4],
  'date-night': [3, 4],
  worship: [3, 4],
  presentation: [4, 5],
  interview: [4, 5],
  'wedding-party': [4, 5],
  errands: [2, 2],
};

const FORMALITY_BY_TRAVEL: Record<WeeklyTravelType, Band> = {
  beach: [1, 2],
  outdoors: [1, 2],
  'flight-day': [2, 2],
  'road-trip': [2, 2],
  'city-break': [2, 3],
  'business-trip': [3, 4],
};

const ACTIVITY_BY_TRAVEL: Partial<Record<WeeklyTravelType, Activity>> = {
  beach: 'swim',
  outdoors: 'athletic',
};

/** Warmth bands by mean °F, from the spec. `outerwear` is the base requirement for the band. */
const WARMTH_THRESHOLDS: Array<{ minMeanF: number; band: Band; outerwear: boolean | 'if-low-under-50' }> = [
  { minMeanF: 80, band: [1, 2], outerwear: false },
  { minMeanF: 65, band: [1, 3], outerwear: false },
  { minMeanF: 50, band: [2, 4], outerwear: 'if-low-under-50' },
  { minMeanF: 35, band: [3, 5], outerwear: true },
  { minMeanF: -Infinity, band: [4, 5], outerwear: true },
];

const NO_FORECAST_BAND: Band = [1, 5];
const RAIN_OUTERWEAR_THRESHOLD = 60;

const WEEKDAYS: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function weekdayOf(dateKey: string): WeekdayKey {
  const [y, m, d] = dateKey.split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d, 12).getDay()];
}

function humanize(key: string): string {
  const text = key.replace(/-/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function warmthFor(weather: DayWeather | null): { band: Band; outerwear: boolean; meanF: number | null } {
  if (!weather || !Number.isFinite(weather.tempHighF) || !Number.isFinite(weather.tempLowF)) {
    return { band: NO_FORECAST_BAND, outerwear: false, meanF: null };
  }
  const meanF = (weather.tempHighF + weather.tempLowF) / 2;
  const row = WARMTH_THRESHOLDS.find(t => meanF >= t.minMeanF)!;
  const base = row.outerwear === 'if-low-under-50' ? weather.tempLowF < 50 : row.outerwear;
  const rainy = (weather.chanceOfRain ?? 0) >= RAIN_OUTERWEAR_THRESHOLD;
  return { band: row.band, outerwear: base || rainy, meanF };
}

export function buildDayRequirement(
  context: WeeklyPlanningContext,
  dateKey: string,
  weather: DayWeather | null,
): DayRequirement {
  const day = weekdayOf(dateKey);
  const travel = (context.travel ?? []).find(t => t.days.includes(day));
  const event = (context.events ?? []).find(e => e.days.includes(day));
  const isWorkday = !context.noWork && (context.workdays ?? []).includes(day) && !!context.dressCode;

  let formality: Band = NON_WORK_BAND;
  let governing = 'Day off';
  let skip: DayRequirement['skip'];
  let activity: Activity = 'everyday';

  // Precedence from the spec: travel > event > dress code.
  if (travel) {
    formality = FORMALITY_BY_TRAVEL[travel.type];
    governing = humanize(travel.type);
    activity = ACTIVITY_BY_TRAVEL[travel.type] ?? 'everyday';
  } else if (event) {
    formality = FORMALITY_BY_EVENT[event.type];
    governing = humanize(event.type);
  } else if (isWorkday) {
    formality = FORMALITY_BY_DRESS_CODE[context.dressCode!];
    governing = context.dressCode === 'uniform' ? 'Uniform day' : `${humanize(context.dressCode!)} workday`;
    if (context.dressCode === 'uniform') skip = 'uniform';
  }

  // The vibe picked for a single day from chat ("cosy" vs "dressy" dinner) sets its band.
  const vibe = context.dayStyle;
  if (vibe?.formality) formality = [vibe.formality[0], vibe.formality[1]] as Band;

  const warmth = warmthFor(weather);
  const special = context.special ?? [];

  const requirement: DayRequirement = {
    date: dateKey,
    formality,
    warmth: warmth.band,
    outerwearRequired: warmth.outerwear,
    activity,
    modest: special.includes('modest'),
    comfortFirst: special.includes('comfort-first'),
    label: warmth.meanF === null ? governing : `${governing}, ${Math.round(warmth.meanF)}°F`,
  };
  if (!travel && event?.lookPreference) requirement.look = event.lookPreference;
  else if (vibe?.look) requirement.look = vibe.look;
  if (skip) requirement.skip = skip;
  return requirement;
}
