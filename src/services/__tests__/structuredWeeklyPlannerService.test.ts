const mockStructuredGenerate = jest.fn();

jest.mock('../ai/base/GeminiService', () => ({
  GeminiService: jest.fn(() => ({
    generateStructuredSingleTurn: (...args: unknown[]) => mockStructuredGenerate(...args),
  })),
}));

import { StructuredWeeklyPlannerService, type StructuredWeeklyPlannerInput } from '../structuredWeeklyPlannerService';
import { getFixtureWardrobe } from '../../features/stylist/__evals__/fixtures/wardrobes';
import { buildRegenerateInput } from '../../features/stylist/buildRegenerateInput';
import { outfitCoreSignature } from '../../features/stylist/engine/planWeek';
import type { SavedWardrobeItem } from '../searchItemToWardrobeService';

const fixture = getFixtureWardrobe('female-full');

const DISTRACTOR: SavedWardrobeItem = {
  id: 'distractor-brooch',
  name: 'Zanzibar Distractor Brooch',
  image_url: 'brooch.jpg',
  source_type: 'user_upload',
  category_type: 'accessories',
  gender_target: 'female',
} as SavedWardrobeItem;

const wardrobeItems = [...fixture.items, DISTRACTOR];

const baseInput = (overrides: Partial<StructuredWeeklyPlannerInput> = {}): StructuredWeeklyPlannerInput => ({
  wardrobeItems,
  context: { dressCode: 'casual', events: [], travel: [], special: [] },
  startDate: new Date(2026, 10, 16),
  userGender: 'female',
  forecastByDate: {},
  prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
  ...overrides,
});

const EXPECTED_DATES = [
  '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22',
];

afterEach(() => {
  jest.useRealTimers();
  mockStructuredGenerate.mockReset();
});

describe('StructuredWeeklyPlannerService', () => {
  it('returns the 7 days starting at startDate', async () => {
    const service = new StructuredWeeklyPlannerService({ generate: jest.fn().mockResolvedValue({ days: [] }) });

    const result = await service.plan(baseInput());

    expect(result.days.map(day => day.date)).toEqual(EXPECTED_DATES);
    expect(result.days.every(day => day.outfit.items.length > 0)).toBe(true);
  });

  it('still returns a deterministic plan when generate fails', async () => {
    const service = new StructuredWeeklyPlannerService({
      generate: jest.fn().mockRejectedValue(new Error('model down')),
    });

    const result = await service.plan(baseInput());

    expect(result.days).toHaveLength(7);
    expect(result.days.every(day => day.outfit.items.length > 0)).toBe(true);
  });

  it('keeps preserved days unchanged', async () => {
    const preserved = {
      '2026-11-16': {
        name: 'Approved Monday',
        createdAt: 1,
        items: [{ id: 'x', name: 'Saved', source: 'wardrobe', wardrobeItemId: 'x', category: 'tops' }],
      },
    } as StructuredWeeklyPlannerInput['preservedOutfits'];
    const service = new StructuredWeeklyPlannerService({ generate: jest.fn().mockResolvedValue({ days: [] }) });

    const result = await service.plan(baseInput({ preservedOutfits: preserved }));

    expect(result.days[0].outfit).toBe(preserved!['2026-11-16']);
  });

  it('makes no model call when all 7 days are preserved', async () => {
    const saved = {
      name: 'Saved',
      createdAt: 1,
      items: [{ id: 'x', name: 'Saved', source: 'wardrobe', wardrobeItemId: 'x', category: 'tops' }],
    };
    const preservedOutfits = Object.fromEntries(EXPECTED_DATES.map(date => [date, saved])) as
      StructuredWeeklyPlannerInput['preservedOutfits'];
    const generate = jest.fn().mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService({ generate });

    const result = await service.plan(baseInput({ preservedOutfits }));

    expect(generate).not.toHaveBeenCalled();
    expect(result.days.every(day => day.outfit === saved)).toBe(true);
  });

  it('makes no model call for an empty wardrobe', async () => {
    const generate = jest.fn().mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService({ generate });

    const result = await service.plan(baseInput({ wardrobeItems: [] }));

    expect(generate).not.toHaveBeenCalled();
    expect(result.days).toHaveLength(7);
  });

  it('sends the model only the validated candidate alternatives', async () => {
    const generate = jest.fn().mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService({ generate });

    await service.plan(baseInput());

    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = generate.mock.calls[0][0] as string;
    const optionLines = prompt.split('\n').filter(line => /^\s+\d+\. \[/.test(line));
    expect(optionLines.length).toBeGreaterThan(0);

    // Every line that names an item is a numbered option line.
    const itemNames = new Set(wardrobeItems.map(item => item.name));
    const linesNamingItems = prompt.split('\n').filter(line => line.includes('['));
    expect(linesNamingItems).toEqual(optionLines);

    // Every named piece in an option is an owned garment, shoe, outer layer or bag.
    const allowedNames = new Set(
      fixture.items
        .filter(item =>
          ['tops', 'bottoms', 'dresses', 'outfit_set', 'footwear', 'outerwear', 'accessories'].includes(item.category_type as string),
        )
        .map(item => item.name),
    );
    for (const line of optionLines) {
      const names = [...line.matchAll(/\[([^,\]]+),/g)].map(match => match[1]);
      expect(names.length).toBeGreaterThan(0);
      names.forEach(name => {
        expect(itemNames.has(name)).toBe(true);
        expect(allowedNames.has(name)).toBe(true);
      });
    }

    // No catalog dump: no ids and no item outside the alternatives.
    expect(prompt).not.toContain(DISTRACTOR.name);
    wardrobeItems.forEach(item => expect(prompt).not.toContain(item.id));
  });

  it('calls Gemini with the chooser schema, 3000 tokens and a 1024 thinking budget by default', async () => {
    mockStructuredGenerate.mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService();

    await service.plan(baseInput());

    expect(mockStructuredGenerate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ required: ['days'] }),
      'You are Gem, the stylist inside Glook. Choose only among the numbered outfits given and explain the choice to the user.',
      3000,
      { thinkingConfig: { thinkingBudget: 1024 } },
    );
  });

  it('falls back to the deterministic plan when the model takes longer than 18 seconds', async () => {
    jest.useFakeTimers();
    mockStructuredGenerate.mockImplementation(() => new Promise(() => {}));
    const service = new StructuredWeeklyPlannerService();

    let settled = false;
    const pending = service.plan(baseInput()).then(result => {
      settled = true;
      return result;
    });

    await jest.advanceTimersByTimeAsync(17_900);
    expect(mockStructuredGenerate).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);

    await jest.advanceTimersByTimeAsync(200);
    const result = await pending;

    expect(settled).toBe(true);
    expect(result.days).toHaveLength(7);
    expect(result.days.every(day => day.outfit.items.length > 0)).toBe(true);
  });

  it('planDay re-plans one day to a different look deterministically, never calling generate', async () => {
    const generate = jest.fn().mockImplementation(async () => ({
      days: [{ date: '2026-11-18', choice: 1, name: 'Model Name', rationale: 'Model rationale.' }],
    }));
    const service = new StructuredWeeklyPlannerService({ generate });
    const week = await service.plan(baseInput());
    const outfits = Object.fromEntries(week.days.map(day => [day.date, day.outfit]));
    const { startDate: _startDate, ...base } = baseInput();
    const input = buildRegenerateInput({ date: '2026-11-18', outfits, base });
    generate.mockClear();

    const day = await service.planDay(input);

    expect(day.date).toBe('2026-11-18');
    expect(generate).not.toHaveBeenCalled();
    expect(day.outfit.name).not.toBe('Model Name');
    expect(day.outfit.rationale).toBeTruthy();
    expect(day.outfit.rationale).not.toBe('Model rationale.');
    expect(input.excludeSignatures).toHaveLength(1);
    expect(day.outfit.items.length).toBeGreaterThan(0);
    const core = outfitCoreSignature(day.outfit);
    expect(core).not.toBeNull();
    expect(input.excludeSignatures).not.toContain(core);
  });
});
