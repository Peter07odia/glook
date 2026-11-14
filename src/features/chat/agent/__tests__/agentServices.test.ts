import { createGemAgentServices, type GemAgentServiceInput } from '../agentServices';
import { getFixtureWardrobe } from '../../../stylist/__evals__/fixtures/wardrobes';
import type { StylistPrefs } from '../../../stylist/engine/scoring';

const wardrobe = getFixtureWardrobe('female-full').items;
const prefs: StylistPrefs = { preferredStyles: ['minimal'], favoriteColors: ['black'], avoidColors: [], recentlyWornIds: new Set<string>(['w1']) };

function makeInput(over: Partial<GemAgentServiceInput> = {}) {
  const loadBase = jest.fn(async () => ({
    weeklyForecast: null,
    plannerDays: { '2026-11-16': { date: '2026-11-16' } as any },
    base: {
      wardrobeItems: wardrobe,
      userGender: 'female' as const,
      forecastByDate: { '2026-11-16': { tempHighF: 60, tempLowF: 45, chanceOfRain: 20, condition: 'Cloudy' } },
      prefs,
      preferenceText: null,
    },
  }));
  const input: GemAgentServiceInput = {
    loadBase,
    loadMemory: jest.fn(async () => 'Likes loafers.'),
    search: jest.fn(async () => [{ id: 'p1', title: 'Loafer', url: 'https://shop.test/1' } as any]),
    profileSummary: () => 'Minimal style.',
    profileGender: () => null,
    ...over,
  };
  return { input, loadBase };
}

describe('createGemAgentServices', () => {
  it('loads the planner base once for wardrobe and planner days in one turn', async () => {
    const { input, loadBase } = makeInput();
    const s = createGemAgentServices(input);
    const [items, days] = await Promise.all([s.loadWardrobe(), s.loadPlannerDays()]);
    expect(loadBase).toHaveBeenCalledTimes(1);
    expect(items).toBe(wardrobe);
    expect(Object.keys(days)).toEqual(['2026-11-16']);
  });

  it('loads afresh on the next turn', async () => {
    const { input, loadBase } = makeInput();
    const s = createGemAgentServices(input);
    await Promise.all([s.loadWardrobe(), s.loadPlannerDays()]);
    await Promise.all([s.loadWardrobe(), s.loadPlannerDays()]);
    expect(loadBase).toHaveBeenCalledTimes(2);
  });

  it('profile uses the loaded gender and prefs', async () => {
    const { input } = makeInput();
    const s = createGemAgentServices(input);
    await s.loadWardrobe();
    expect(s.getProfile()).toEqual({ userGender: 'female', profileSummary: 'Minimal style.', stylingDetails: null, prefs });
  });

  it('profile falls back to the profile gender and empty prefs before any load', () => {
    const { input } = makeInput({ profileGender: () => 'male' });
    const p = createGemAgentServices(input).getProfile();
    expect(p.userGender).toBe('male');
    expect(p.prefs.preferredStyles).toEqual([]);
    expect(p.prefs.recentlyWornIds.size).toBe(0);
  });

  it('forecast reads the loaded week and is null for unknown dates', async () => {
    const { input } = makeInput();
    const s = createGemAgentServices(input);
    await s.loadWardrobe();
    await expect(s.getForecast('2026-11-16')).resolves.toEqual({ tempHighF: 60, tempLowF: 45, chanceOfRain: 20, condition: 'Cloudy' });
    await expect(s.getForecast('2026-12-30')).resolves.toBeNull();
  });

  it('a failed wardrobe load rejects, and planner days then fall back to empty', async () => {
    const { input } = makeInput({ loadBase: jest.fn(async () => { throw new Error('offline'); }) });
    const s = createGemAgentServices(input);
    const wardrobeP = s.loadWardrobe();
    await expect(s.loadPlannerDays()).resolves.toEqual({});
    await expect(wardrobeP).rejects.toThrow('offline');
  });

  it('searchProducts passes the limit and returns [] when search fails', async () => {
    const { input } = makeInput();
    const s = createGemAgentServices(input);
    await s.searchProducts('black loafers', { limit: 25 });
    expect(input.search).toHaveBeenCalledWith('black loafers', 25);
    const failing = createGemAgentServices(makeInput({ search: jest.fn(async () => null) }).input);
    await expect(failing.searchProducts('x', { limit: 5 })).resolves.toEqual([]);
  });

  it('memory passes through and a failure becomes null', async () => {
    const { input } = makeInput();
    await expect(createGemAgentServices(input).loadMemory()).resolves.toBe('Likes loafers.');
    const failing = createGemAgentServices(makeInput({ loadMemory: jest.fn(async () => { throw new Error('x'); }) }).input);
    await expect(failing.loadMemory()).resolves.toBeNull();
  });
});
