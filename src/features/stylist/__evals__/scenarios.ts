/** The 12 evaluation weeks. All start Monday 2026-11-16. */
import type { WeekdayKey, WeeklyPlanningContext } from '../../planner/types';
import type { FixtureWardrobe } from './fixtures/wardrobes';

export interface ScenarioWeather {
  tempHighF: number;
  tempLowF: number;
  chanceOfRain: number;
  condition: string;
}

export interface EvalScenario {
  id: string;
  wardrobe: FixtureWardrobe['id'];
  /** YYYY-MM-DD, a Monday */
  startDate: string;
  context: WeeklyPlanningContext;
  weather: Record<string, ScenarioWeather | null>;
}

const START = '2026-11-16';
const WEEKDAYS: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

export function weekDates(startDate: string): string[] {
  const [y, m, d] = startDate.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(y, m - 1, d + i, 12);
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${mm}-${dd}`;
  });
}

function sameWeather(hi: number, lo: number, condition: string, rain = 10): EvalScenario['weather'] {
  return Object.fromEntries(weekDates(START).map(date => [date, { tempHighF: hi, tempLowF: lo, chanceOfRain: rain, condition }]));
}

function context(over: Partial<WeeklyPlanningContext>): WeeklyPlanningContext {
  return { events: [], travel: [], special: [], ...over };
}

const work = (dressCode: WeeklyPlanningContext['dressCode']) => ({ workdays: WEEKDAYS, dressCode });

const rainyMidweek: EvalScenario['weather'] = (() => {
  const weather = sameWeather(62, 54, 'Cloudy');
  for (const date of weekDates(START).slice(1, 4)) weather[date] = { tempHighF: 62, tempLowF: 54, chanceOfRain: 80, condition: 'Rain' };
  return weather;
})();

export const EVAL_SCENARIOS: EvalScenario[] = [
  {
    id: 'f-office-cold',
    wardrobe: 'female-full',
    startDate: START,
    context: context(work('business-casual')),
    weather: sameWeather(45, 35, 'Cloudy'),
  },
  {
    id: 'f-office-hot',
    wardrobe: 'female-full',
    startDate: START,
    context: context(work('business-casual')),
    weather: sameWeather(88, 76, 'Sunny'),
  },
  {
    id: 'f-wedding-date',
    wardrobe: 'female-full',
    startDate: START,
    context: context({
      noWork: true,
      events: [
        { type: 'wedding-party', days: ['sat'], lookPreference: 'elegant' },
        { type: 'date-night', days: ['fri'], lookPreference: 'romantic' },
      ],
    }),
    weather: sameWeather(68, 55, 'Partly cloudy'),
  },
  {
    id: 'f-modest-comfort',
    wardrobe: 'female-full',
    startDate: START,
    context: context({ noWork: true, special: ['modest', 'comfort-first'] }),
    weather: sameWeather(72, 60, 'Sunny'),
  },
  {
    id: 'f-beach-trip',
    wardrobe: 'female-full',
    startDate: START,
    context: context({ noWork: true, travel: [{ type: 'beach', days: ['sat', 'sun'] }] }),
    weather: sameWeather(86, 78, 'Sunny'),
  },
  {
    id: 'f-sparse',
    wardrobe: 'female-sparse',
    startDate: START,
    context: context({ ...work('surprise-me'), surpriseMe: true }),
    weather: sameWeather(60, 48, 'Cloudy'),
  },
  {
    id: 'm-office-pro',
    wardrobe: 'male-full',
    startDate: START,
    context: context({ ...work('business-professional'), events: [{ type: 'interview', days: ['wed'] }] }),
    weather: sameWeather(50, 38, 'Cloudy'),
  },
  {
    id: 'm-casual-rain',
    wardrobe: 'male-full',
    startDate: START,
    context: context(work('casual')),
    weather: rainyMidweek,
  },
  {
    id: 'm-formal-event',
    wardrobe: 'male-full',
    startDate: START,
    context: context({
      noWork: true,
      events: [
        { type: 'wedding-party', days: ['sat'] },
        { type: 'presentation', days: ['tue'] },
      ],
    }),
    weather: sameWeather(70, 58, 'Sunny'),
  },
  {
    id: 'm-sparse-cold',
    wardrobe: 'male-sparse',
    startDate: START,
    context: context(work('casual')),
    weather: sameWeather(30, 20, 'Snow'),
  },
  {
    id: 'm-untagged',
    wardrobe: 'mixed-untagged',
    startDate: START,
    context: context(work('smart-casual')),
    weather: sameWeather(65, 52, 'Partly cloudy'),
  },
  {
    id: 'f-large-no-weather',
    wardrobe: 'large',
    startDate: START,
    context: context(work('business-casual')),
    weather: Object.fromEntries(weekDates(START).map(date => [date, null])),
  },
];
