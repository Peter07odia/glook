/** Photo judge fix round: budgets, rotation, latency, lenient parsing. Fakes only. */
import { buildDayRequirement } from '../dayRequirements';
import { generateCandidates, type Candidate } from '../engine/candidates';
import { toEngineItems } from '../engine/engineItem';
import { buildJudgeParts, JUDGE_MAX_PAYLOAD_CHARS, judgeDay, type JudgeGenerate, type JudgePart, type PhotoJudge } from '../engine/photoJudge';
import { planDay, planWeek, type PlanWeekInput } from '../engine/planWeek';
import { FOOTWEAR_SOFT_MAX } from '../engine/weekAssign';
import { getFixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import { EVAL_SCENARIOS, weekDates } from '../__evals__/scenarios';

const PREFS = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
const w = getFixtureWardrobe('female-full');
const s = EVAL_SCENARIOS.find(x => x.id === 'f-office-cold')!;
const items = toEngineItems(w.items, 'female');
const day0 = weekDates(s.startDate)[0];
const req = buildDayRequirement(s.context, day0, s.weather[day0] ?? null);
const options = (n: number): Candidate[] => generateCandidates(items, req, PREFS, { keep: 64 }).candidates.slice(0, n);
const ctx = { userGender: 'female' as const };
const fakeImage = (url: string) => Promise.resolve({ data: `b64:${url}`, mimeType: 'image/jpeg' });
const textOf = (parts: JudgePart[]) => (parts[0] as { text: string }).text;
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

test('photos stop once the base64 total passes the 4MB budget', async () => {
  const big = () => Promise.resolve({ data: 'x'.repeat(900_000), mimeType: 'image/jpeg' });
  const parts = await buildJudgeParts(options(5), req, ctx, big);
  const total = parts.reduce((sum, p) => sum + ('inlineData' in p ? p.inlineData.data.length : 0), 0);
  expect(JUDGE_MAX_PAYLOAD_CHARS).toBe(4_000_000);
  expect(total).toBeLessThanOrEqual(JUDGE_MAX_PAYLOAD_CHARS);
  expect(parts.filter(p => 'inlineData' in p).length).toBe(4);
});

test.each([' a ', 'Option B', 'option c'])('the choice is parsed leniently (%s)', async raw => {
  const result = await judgeDay(options(5), req, ctx, judgeWith(async () => ({ choice: raw, rejected: [], note: 'Works.' })));
  expect(result?.index).toBe({ ' a ': 0, 'Option B': 1, 'option c': 2 }[raw]);
});

test('all rejected twice: the candidate with the fewest rejections wins, ties in engine order', async () => {
  const generate = jest
    .fn()
    .mockResolvedValueOnce({ choice: null, rejected: ['A', 'B', 'C', 'D', 'E'].map(option => ({ option, reason: 'x' })), note: '' })
    .mockResolvedValueOnce({ choice: null, rejected: ['A', 'C', 'D', 'E'].map(option => ({ option, reason: 'x' })), note: '' });
  expect(await judgeDay(options(10), req, ctx, judgeWith(generate))).toEqual({ index: 6, note: '', name: '' });
  const tie = jest.fn(async () => ({ choice: null, rejected: [], note: '' }));
  expect((await judgeDay(options(10), req, ctx, judgeWith(tie)))?.index).toBe(0);
});

test('planDay uses a single batch: no retry on all rejected', async () => {
  const generate = jest.fn(async () => ({ choice: null, rejected: [], note: '' }));
  await planDay({ ...input({ judge: judgeWith(generate) }), date: weekDates(s.startDate)[2], excludeSignatures: [] });
  expect(generate).toHaveBeenCalledTimes(1);
});

test('a week plan fetches each item photo once', async () => {
  const loadImage = jest.fn(fakeImage);
  const generate = jest.fn(async () => ({ choice: 'A', rejected: [], note: 'Works.' }));
  await planWeek(input({ judge: judgeWith(generate, { loadImage }) }));
  expect(generate.mock.calls.length).toBeGreaterThan(1);
  const urls = loadImage.mock.calls.map(c => c[0]);
  expect(new Set(urls).size).toBe(urls.length);
});

test('the prompt names shoes and bags already planned this week', async () => {
  const prompts: string[] = [];
  await planWeek(input({ judge: judgeWith(async parts => {
    prompts.push(textOf(parts));
    return { choice: 'A', rejected: [], note: 'Works.' };
  }) }));
  expect(prompts.some(p => /Already planned on other days this week \(avoid repeating\): shoes: .+/.test(p))).toBe(true);
});

test('a judge that always prefers the same boots gets them on at most FOOTWEAR_SOFT_MAX days', async () => {
  const plain = await planWeek(input());
  const counts = new Map<string, number>();
  for (const d of plain.days) for (const i of d.outfit.items) if (i.category === 'footwear') counts.set(i.name, (counts.get(i.name) ?? 0) + 1);
  // The boots the judge loves: any footwear the engine offers.
  const favourite = items.filter(i => i.category === 'footwear').map(i => i.name)[0];
  const generate: JudgeGenerate = async parts => {
    const lines = textOf(parts).split('\n').filter(l => /^Option [A-E]:/.test(l));
    const hit = lines.find(l => l.includes(`shoes: ${favourite}`));
    return { choice: hit ? hit.slice(7, 8) : 'A', rejected: [], note: 'Works.' };
  };
  const judged = await planWeek(input({ judge: judgeWith(generate) }));
  const days = judged.days.filter(d => d.outfit.items.some(i => i.name === favourite)).length;
  expect(days).toBeLessThanOrEqual(Math.max(FOOTWEAR_SOFT_MAX, counts.get(favourite) ?? 0));
  expect(days).toBeLessThanOrEqual(FOOTWEAR_SOFT_MAX);
});
