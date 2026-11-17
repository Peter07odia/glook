/**
 * The photo judge: the planner's chooser looks at item photos and picks among
 * the engine's top candidates. All model calls and images are fakes.
 */
import { auditWeek } from '../audit/auditOutfit';
import { buildDayRequirement } from '../dayRequirements';
import { generateCandidates, type Candidate } from '../engine/candidates';
import { toEngineItems } from '../engine/engineItem';
import {
  buildJudgeParts,
  JUDGE_MAX_IMAGES,
  JUDGE_OPTIONS,
  judgeDay,
  PHOTO_JUDGE_SCHEMA,
  type JudgeGenerate,
  type JudgePart,
  type PhotoJudge,
} from '../engine/photoJudge';
import { planDay, planWeek, type PlanWeekInput } from '../engine/planWeek';
import { getFixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import { EVAL_SCENARIOS, weekDates } from '../__evals__/scenarios';
import type { WeeklyPlanDraft } from '../../planner/types';

const PREFS = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
const w = getFixtureWardrobe('female-full');
const s = EVAL_SCENARIOS.find(x => x.id === 'f-office-cold')!;
const items = toEngineItems(w.items, 'female');
const req = buildDayRequirement(s.context, weekDates(s.startDate)[0], s.weather[weekDates(s.startDate)[0]] ?? null);
const options = (n: number): Candidate[] => generateCandidates(items, req, PREFS, { keep: 64 }).candidates.slice(0, n);

const fakeImage = (url: string) => Promise.resolve({ data: `b64:${url}`, mimeType: 'image/jpeg' });
const texts = (parts: JudgePart[]) => parts.filter((p): p is { text: string } => 'text' in p).map(p => p.text);
const images = (parts: JudgePart[]) => parts.filter(p => 'inlineData' in p);

const judgeWith = (generate: JudgeGenerate, over: Partial<PhotoJudge> = {}): PhotoJudge => ({
  generate,
  loadImage: jest.fn(fakeImage),
  timeoutMs: 200,
  ...over,
});

const input = (over: Partial<PlanWeekInput> = {}): PlanWeekInput => ({
  wardrobeItems: w.items,
  userGender: 'female',
  context: s.context,
  dates: weekDates(s.startDate),
  forecastByDate: s.weather,
  prefs: PREFS,
  ...over,
});

const ids = (draft: WeeklyPlanDraft) => draft.days.map(d => d.outfit.items.map(i => i.id));
const rationales = (draft: WeeklyPlanDraft) => draft.days.map(d => d.outfit.rationale);

describe('buildJudgeParts', () => {
  test('labels the options A-E and each photo with its item, once per item', async () => {
    const opts = options(5);
    const parts = await buildJudgeParts(opts, req, { userGender: 'female' }, fakeImage);
    const prompt = texts(parts)[0];
    for (const letter of ['A', 'B', 'C', 'D', 'E']) expect(prompt).toMatch(new RegExp(`^Option ${letter}:`, 'm'));
    const uniqueItems = new Set(opts.flatMap(c => [...c.core, c.footwear, ...(c.outerwear ? [c.outerwear] : []), ...(c.bag ? [c.bag] : [])]).map(i => i.id));
    expect(images(parts).length).toBe(Math.min(uniqueItems.size, JUDGE_MAX_IMAGES));
    const photoLabels = texts(parts).filter(t => t.startsWith('Photo '));
    expect(photoLabels.length).toBe(images(parts).length);
    expect(new Set(photoLabels).size).toBe(photoLabels.length);
    // Every photo label is followed by its image.
    parts.forEach((p, i) => {
      if ('text' in p && p.text.startsWith('Photo ')) expect('inlineData' in parts[i + 1]).toBe(true);
    });
  });

  test('never sends more than 24 images', async () => {
    const opts = options(5);
    const many = opts.map((c, n) => ({
      ...c,
      core: c.core.map(i => ({ ...i, id: `${i.id}-${n}` })),
      footwear: { ...c.footwear, id: `${c.footwear.id}-${n}` },
      bag: { ...c.footwear, id: `bag-${n}`, category: 'accessories' as const, isBag: true },
      outerwear: { ...c.footwear, id: `coat-${n}`, category: 'outerwear' as const },
      notes: [],
    }));
    const extra = many.map(c => ({ ...c, core: [...c.core, { ...c.core[0], id: `${c.core[0].id}-x` }] }));
    const parts = await buildJudgeParts(extra, req, { userGender: 'female' }, fakeImage);
    expect(images(parts).length).toBe(JUDGE_MAX_IMAGES);
  });

  test('the prompt carries the stylist checks and the day', async () => {
    const parts = await buildJudgeParts(options(3), req, { userGender: 'female', preferenceText: 'no heels' }, fakeImage);
    const prompt = texts(parts)[0];
    expect(prompt).toContain('logos and monograms count as prints');
    expect(prompt).toContain('sporty');
    expect(prompt).toContain(req.label);
    expect(prompt).toContain('no heels');
    expect(prompt).toContain('short item nouns');
  });

  test('a photo that fails to load is skipped, not fatal', async () => {
    const parts = await buildJudgeParts(options(2), req, { userGender: 'female' }, () => Promise.resolve(null));
    expect(images(parts)).toEqual([]);
    expect(texts(parts)[0]).toMatch(/^Option A:/m);
  });

  test('the schema returns choice A-E or null, rejected reasons and a note', () => {
    const props = PHOTO_JUDGE_SCHEMA.properties as Record<string, any>;
    expect(props.choice).toEqual({ type: 'string', enum: ['A', 'B', 'C', 'D', 'E'], nullable: true });
    expect(props.rejected.items.properties).toHaveProperty('option');
    expect(props.rejected.items.properties).toHaveProperty('reason');
    expect(props.note).toEqual({ type: 'string' });
  });
});

describe('judgeDay', () => {
  const ctx = { userGender: 'female' as const };

  test('returns the chosen option and its note', async () => {
    const generate = jest.fn(async () => ({ choice: 'C', rejected: [{ option: 'A', reason: 'tee with suit' }], note: 'The knit softens the trousers.', name: 'Soft tailoring' }));
    const result = await judgeDay(options(8), req, ctx, judgeWith(generate));
    expect(result).toEqual({ index: 2, note: 'The knit softens the trousers.', name: 'Soft tailoring', rejected: [0] });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  test('sends at most five options per call', async () => {
    let prompt = '';
    await judgeDay(options(9), req, ctx, judgeWith(async parts => {
      prompt = texts(parts)[0];
      return { choice: 'A', rejected: [], note: 'Works.' };
    }));
    expect(prompt).not.toMatch(/^Option F:/m);
    expect(JUDGE_OPTIONS).toBe(5);
  });

  test('all rejected: tries the next five once, offsetting the choice', async () => {
    const generate = jest
      .fn()
      .mockResolvedValueOnce({ choice: null, rejected: [{ option: 'A', reason: 'x' }], note: '' })
      .mockResolvedValueOnce({ choice: 'B', rejected: [], note: 'Clean and calm.' });
    expect(await judgeDay(options(10), req, ctx, judgeWith(generate))).toEqual({ index: 6, note: 'Clean and calm.', name: '', rejected: [0] });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  test('all rejected twice with no reasons: the engine top (fewest rejections, engine order) stands', async () => {
    const generate = jest.fn(async () => ({ choice: null, rejected: [], note: '' }));
    expect(await judgeDay(options(10), req, ctx, judgeWith(generate))).toEqual({ index: 0, note: '', name: '', rejected: [] });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  test('all rejected with no further candidates: the engine pick stands after one call', async () => {
    const generate = jest.fn(async () => ({ choice: null, rejected: [], note: '' }));
    expect((await judgeDay(options(4), req, ctx, judgeWith(generate)))?.index).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  test('timeout: the engine pick stands', async () => {
    const generate = jest.fn(() => new Promise<never>(() => undefined));
    expect(await judgeDay(options(5), req, ctx, judgeWith(generate, { timeoutMs: 20 }))).toBeNull();
  });

  test.each([
    ['a thrown parse error', () => Promise.reject(new Error('Gemini did not return valid JSON'))],
    ['a letter outside the options', () => Promise.resolve({ choice: 'E', rejected: [], note: 'x' })],
    ['an unknown letter', () => Promise.resolve({ choice: 'Q', rejected: [], note: 'x' })],
    ['a string body', () => Promise.resolve('not json')],
    ['a missing body', () => Promise.resolve(undefined)],
  ])('bad JSON (%s): the engine pick stands', async (_label, impl) => {
    expect(await judgeDay(options(3), req, ctx, judgeWith(jest.fn(impl as JudgeGenerate)))).toBeNull();
  });

  test('a single option is not worth a call', async () => {
    const generate = jest.fn();
    expect(await judgeDay(options(1), req, ctx, judgeWith(generate))).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  test('keeps the note to one sentence', async () => {
    const generate = jest.fn(async () => ({ choice: 'A', rejected: [], note: 'The coat frames the dress. Also the boots are warm.' }));
    expect((await judgeDay(options(3), req, ctx, judgeWith(generate)))?.note).toBe('The coat frames the dress.');
  });
});

describe('planWeek and planDay with the photo judge', () => {
  test('the weekly plan uses the judge choice and its note', async () => {
    const judge = judgeWith(async () => ({ choice: 'B', rejected: [{ option: 'A', reason: 'clash' }], note: 'The knit and trousers share one calm palette.' }));
    const plain = await planWeek(input());
    const judged = await planWeek(input({ judge }));
    expect(rationales(judged)).toContain('The knit and trousers share one calm palette.');
    expect(ids(judged)).not.toEqual(ids(plain));
  });

  test('a failing judge gives exactly the engine plan', async () => {
    const plain = await planWeek(input());
    for (const generate of [
      async () => {
        throw new Error('network');
      },
      () => new Promise<never>(() => undefined),
      async () => ({ choice: 'Z' }),
      async () => ({ choice: null, rejected: [], note: '' }),
    ] as JudgeGenerate[]) {
      const judged = await planWeek(input({ judge: judgeWith(generate, { timeoutMs: 20 }) }));
      expect(ids(judged)).toEqual(ids(plain));
      expect(rationales(judged)).toEqual(rationales(plain));
    }
  });

  test('at most three judge calls run at once', async () => {
    let active = 0;
    let peak = 0;
    const generate: JudgeGenerate = async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 5));
      active -= 1;
      return { choice: 'A', rejected: [], note: 'Works.' };
    };
    const spy = jest.fn(generate);
    await planWeek(input({ judge: judgeWith(spy) }));
    expect(spy.mock.calls.length).toBeGreaterThan(3);
    expect(peak).toBeLessThanOrEqual(3);
  });

  test('judged weeks stay hard-rule clean and within rotation, whatever the judge picks', async () => {
    for (const letter of ['A', 'B', 'C', 'D', 'E']) {
      const draft = await planWeek(input({ judge: judgeWith(async () => ({ choice: letter, rejected: [], note: 'Works.' })) }));
      const catalog = new Map(items.map(i => [i.id, i]));
      const violations = auditWeek({
        days: draft.days.map(d => ({
          date: d.date,
          itemIds: d.outfit.items.map(i => i.id),
          requirement: buildDayRequirement(s.context, d.date, s.weather[d.date] ?? null),
        })),
        catalog,
        userGender: 'female',
      });
      expect(violations).toEqual([]);
    }
  });

  test('"Plan this day" and "Try another look" go through the judge', async () => {
    const generate = jest.fn(async () => ({ choice: 'B', rejected: [], note: 'A sharp, warm day look.' }));
    const date = weekDates(s.startDate)[2];
    const day = await planDay({ ...input({ judge: judgeWith(generate) }), date, excludeSignatures: [] });
    expect(generate).toHaveBeenCalled();
    expect(day.outfit.rationale).toBe('A sharp, warm day look.');
  });
});
