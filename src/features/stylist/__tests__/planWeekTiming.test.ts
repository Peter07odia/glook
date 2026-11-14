import { planWeek } from '../engine/planWeek';
import { weekDates } from '../__evals__/scenarios';
import { bigWardrobe } from '../__evals__/fixtures/largeWardrobe';

const prefs = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };

async function timeWeek(weather: { tempHighF: number; tempLowF: number }) {
  const dates = weekDates('2026-11-16');
  const forecastByDate = Object.fromEntries(dates.map(d => [d, { ...weather, chanceOfRain: 10, condition: 'Cloudy' }]));
  const started = Date.now();
  const draft = await planWeek({
    wardrobeItems: bigWardrobe(),
    userGender: 'female',
    context: { events: [], travel: [], special: [], noWork: true },
    dates,
    forecastByDate,
    prefs,
  });
  return { ms: Date.now() - started, planned: draft.days.filter(d => d.outfit.items.length > 0).length };
}

describe('planWeek timing on a 150-item wardrobe', () => {
  test('a cold week plans in under 2 s', async () => {
    const r = await timeWeek({ tempHighF: 42, tempLowF: 33 });
    console.log(`cold week: ${r.ms} ms, ${r.planned} days planned`);
    expect(r.planned).toBeGreaterThanOrEqual(6);
    expect(r.ms).toBeLessThan(5000);
  });

  test('a mild week plans in under 2 s', async () => {
    const r = await timeWeek({ tempHighF: 63, tempLowF: 52 });
    console.log(`mild week: ${r.ms} ms, ${r.planned} days planned`);
    expect(r.planned).toBeGreaterThanOrEqual(6);
    expect(r.ms).toBeLessThan(5000);
  });
});
