import {
  applyChoices,
  buildChooserPrompt,
  chooseAndExplain,
  CHOOSER_RESPONSE_SCHEMA,
  type ChooserChoice,
} from '../engine/chooser';
import type { Candidate } from '../engine/candidates';
import type { EngineItem } from '../engine/engineItem';
import type { WeekAssignment } from '../engine/weekAssign';
import type { DayRequirement } from '../types';

const item = (id: string, name: string, category: string): EngineItem =>
  ({
    id,
    name,
    category,
    attrs: { formality: 3, warmth: 2, colorFamily: 'blue' },
    styles: [],
    isBag: false,
    isHeel: false,
  }) as unknown as EngineItem;

const shoe = item('shoe', 'Zzz Loafers', 'footwear');
const cand = (ids: string[]): Candidate => ({
  core: ids.map((id) => item(id, `Name ${id}`, 'tops')),
  footwear: shoe,
  score: 1,
  notes: [],
  signature: [...ids].sort().join('|'),
});
const asg = (date: string, alts: Candidate[]): WeekAssignment => ({ date, pick: alts[0] ?? null, alternatives: alts });
const req = (date: string): DayRequirement =>
  ({ date, label: `Label ${date}`, look: 'sleek', formality: [2, 4], warmth: [1, 3] }) as unknown as DayRequirement;
const choice = (date: string, n: number, extra: Partial<ChooserChoice> = {}): ChooserChoice => ({
  date,
  choice: n,
  name: 'Easy Monday',
  rationale: 'Works for the office.',
  ...extra,
});
const ids = (c: Candidate | null | undefined) => c?.core.map((i) => i.id);

describe('buildChooserPrompt', () => {
  it('lists every alternative item and nothing outside them', () => {
    const assignments = [asg('d1', [cand(['a', 'b']), cand(['c', 'd'])]), asg('d2', [cand(['e', 'f'])])];
    const outside = cand(['zz']);
    const prompt = buildChooserPrompt({
      assignments,
      requirements: { d1: req('d1'), d2: req('d2') },
      userGender: 'female',
      preferenceText: 'loves minimal looks',
    });
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) expect(prompt).toContain(`Name ${id}`);
    expect(prompt).toContain('Zzz Loafers');
    expect(prompt).not.toContain(`Name ${outside.core[0].id}`);
    expect(prompt).toContain('Label d1');
    expect(prompt).toContain('sleek');
    expect(prompt).toContain('female');
    expect(prompt).toContain('loves minimal looks');
    expect(prompt).toContain('Smart casual');
    expect(prompt).toContain('Light');
    expect(prompt).toContain('blue');
  });

  it('includes each item\'s details so the model can coordinate pieces', () => {
    const dress = { ...item('dress', 'Viola Dress', 'dresses'), details: 'Black vegan leather shirt dress with a plunging collar' } as EngineItem;
    const prompt = buildChooserPrompt({
      assignments: [asg('d1', [{ ...cand([]), core: [dress] }])],
      requirements: { d1: req('d1') },
      userGender: null,
    });
    expect(prompt).toContain('Black vegan leather shirt dress with a plunging collar');
  });

  it('skips days without a pick or alternatives', () => {
    const prompt = buildChooserPrompt({
      assignments: [asg('d1', []), asg('d2', [cand(['e'])])],
      requirements: { d1: req('d1'), d2: req('d2') },
      userGender: null,
    });
    expect(prompt).not.toContain('Label d1');
    expect(prompt).toContain('Label d2');
  });
});

describe('chooseAndExplain', () => {
  const input = {
    assignments: [asg('d1', [cand(['a']), cand(['b'])]), asg('d2', [cand(['c'])])],
    requirements: { d1: req('d1'), d2: req('d2') },
    userGender: null,
  };

  it('does not call generate when no day has a pick', async () => {
    const generate = jest.fn(async () => ({ days: [] }));
    const empty = {
      assignments: [asg('d1', []), { date: 'd2', pick: null, alternatives: [cand(['c'])] }],
      requirements: { d1: req('d1'), d2: req('d2') },
      userGender: null,
    };
    expect(await chooseAndExplain(empty, generate)).toEqual({});
    expect(await chooseAndExplain({ ...empty, assignments: [] }, generate)).toEqual({});
    expect(generate).not.toHaveBeenCalled();
  });

  it('returns {} when generate throws', async () => {
    expect(await chooseAndExplain(input, async () => { throw new Error('boom'); })).toEqual({});
  });

  it('returns {} on a malformed response', async () => {
    expect(await chooseAndExplain(input, async () => ({}) as never)).toEqual({});
    expect(await chooseAndExplain(input, async () => ({ days: 'x' }) as never)).toEqual({});
  });

  it('passes the schema and drops invalid entries, trimming strings', async () => {
    const generate = jest.fn(async (_p: string, _s: Record<string, unknown>) => ({
      days: [
        choice('d1', 2, { name: '  Nice Look ', rationale: ' Good. ' }),
        choice('unknown', 1),
        choice('d2', 1.5),
        choice('d2', 1, { name: '   ' }),
      ],
    }));
    const out = await chooseAndExplain(input, generate);
    expect(generate.mock.calls[0][1]).toBe(CHOOSER_RESPONSE_SCHEMA);
    expect(out).toEqual({ d1: { date: 'd1', choice: 2, name: 'Nice Look', rationale: 'Good.' } });
  });

  it('drops a name over 40 chars but keeps choice and rationale', async () => {
    const out = await chooseAndExplain(input, async () => ({
      days: [choice('d1', 1, { name: 'x'.repeat(41) })],
    }));
    expect(out.d1.name).toBe('');
    expect(out.d1.choice).toBe(1);
    expect(out.d1.rationale).toBe('Works for the office.');
  });

  it('cuts a long rationale at the last sentence end within 300, else drops it', async () => {
    const s = 'A'.repeat(100) + '. ';
    const long = s.repeat(4); // 4 sentences, > 300 chars
    const out = await chooseAndExplain(input, async () => ({
      days: [choice('d1', 1, { rationale: long }), choice('d2', 1, { rationale: 'B'.repeat(350) })],
    }));
    expect(out.d1.rationale.length).toBeLessThanOrEqual(300);
    expect(out.d1.rationale.endsWith('.')).toBe(true);
    expect(out.d2.rationale).toBe('');
  });
});

describe('applyChoices', () => {
  it('returns engine picks when there are no choices', () => {
    const a = [asg('d1', [cand(['a']), cand(['b'])])];
    const out = applyChoices(a, {});
    expect(ids(out[0].pick)).toEqual(['a']);
    expect(out[0].name).toBeUndefined();
  });

  it('applies a valid choice with name and rationale', () => {
    const a = [asg('d1', [cand(['a']), cand(['b'])])];
    const out = applyChoices(a, { d1: choice('d1', 2) });
    expect(ids(out[0].pick)).toEqual(['b']);
    expect(out[0].name).toBe('Easy Monday');
    expect(out[0].rationale).toBe('Works for the office.');
    expect(ids(a[0].pick)).toEqual(['a']); // not mutated
  });

  it('rejects out-of-range indexes', () => {
    const a = [asg('d1', [cand(['a']), cand(['b'])])];
    for (const n of [0, 3, -1]) {
      const out = applyChoices(a, { d1: choice('d1', n) });
      expect(ids(out[0].pick)).toEqual(['a']);
      expect(out[0].name).toBeUndefined();
      expect(out[0].rationale).toBeUndefined();
    }
  });

  it('rejects a choice that creates a third use of an item', () => {
    const a = [
      asg('d1', [cand(['x', 'p1'])]),
      asg('d2', [cand(['x', 'p2'])]),
      asg('d3', [cand(['y', 'p3']), cand(['x', 'p4'])]),
    ];
    const out = applyChoices(a, { d3: choice('d3', 2) });
    expect(ids(out[2].pick)).toEqual(['y', 'p3']);
    expect(out[2].name).toBeUndefined();
  });

  it('when a choice breaks rotation, falls back to an option the judge did not reject', () => {
    const a = [
      asg('d1', [cand(['x', 'p1'])]),
      asg('d2', [cand(['x', 'p2'])]),
      asg('d3', [cand(['y', 'p3']), cand(['x', 'p4']), cand(['w', 'p5']), cand(['z', 'p6'])]),
    ];
    // The judge chose option 2 (a third use of x) and rejected options 1 and 3 as clashes.
    const out = applyChoices(a, { d3: choice('d3', 2, { rejected: [1, 3] }) });
    expect(ids(out[2].pick)).toEqual(['z', 'p6']);
    expect(out[2].name).toBeUndefined();
  });

  it('rejects a repeated signature', () => {
    const a = [asg('d1', [cand(['x', 'y'])]), asg('d2', [cand(['q']), cand(['y', 'x'])])];
    const out = applyChoices(a, { d2: choice('d2', 2) });
    expect(ids(out[1].pick)).toEqual(['q']);
  });

  it('rejects a choice that breaks preserved use or signatures', () => {
    const a = [asg('d1', [cand(['a']), cand(['b'])])];
    expect(
      ids(applyChoices(a, { d1: choice('d1', 2) }, { use: { b: 2 }, signatures: [] })[0].pick),
    ).toEqual(['a']);
    expect(
      ids(applyChoices(a, { d1: choice('d1', 2) }, { use: {}, signatures: ['b'] })[0].pick),
    ).toEqual(['a']);
  });

  it('accepts a choice when saved days already break rotation, if it adds no new violation', () => {
    // Saved days already use top "t" three times (over the twice-a-week limit).
    const preserved = { use: { t: 3, x: 1, y: 1, z: 1 }, signatures: ['t|x', 't|y', 't|z'] };
    const a = [asg('d1', [cand(['a']), cand(['b']), cand(['t', 'q'])])];

    const other = applyChoices(a, { d1: choice('d1', 2) }, preserved)[0];
    expect(ids(other.pick)).toEqual(['b']);
    expect(other.name).toBe('Easy Monday');
    expect(other.rationale).toBe('Works for the office.');

    const same = applyChoices(a, { d1: choice('d1', 1) }, preserved)[0];
    expect(ids(same.pick)).toEqual(['a']);
    expect(same.name).toBe('Easy Monday');
    expect(same.rationale).toBe('Works for the office.');

    // A choice that makes the existing violation worse is still rejected.
    const worse = applyChoices(a, { d1: choice('d1', 3) }, preserved)[0];
    expect(ids(worse.pick)).toEqual(['a']);
    expect(worse.name).toBeUndefined();
  });

  it('rotation caps follow the category: a bottom may be chosen a third time, a top may not', () => {
    const bottom = (id: string) => item(id, `Name ${id}`, 'bottoms');
    const top = (id: string) => item(id, `Name ${id}`, 'tops');
    const pair = (t: string, b: string): Candidate => ({
      core: [top(t), bottom(b)], footwear: shoe, score: 1, notes: [], signature: [t, b].sort().join('|'),
    });
    const a = [asg('d1', [pair('t1', 'b1'), pair('t2', 'jeans')])];
    const bottomOut = applyChoices(a, { d1: choice('d1', 2) }, { use: { jeans: 2 }, signatures: [] })[0];
    expect(ids(bottomOut.pick)).toEqual(['t2', 'jeans']);
    const topOut = applyChoices(a, { d1: choice('d1', 2) }, { use: { t2: 2 }, signatures: [] })[0];
    expect(ids(topOut.pick)).toEqual(['t1', 'b1']);
  });

  it('keeps input order and null picks', () => {
    const a = [asg('d2', [cand(['a'])]), asg('d1', [])];
    const out = applyChoices(a, {});
    expect(out.map((o) => o.date)).toEqual(['d2', 'd1']);
    expect(out[1].pick).toBeNull();
  });
});

describe('chooser item description', () => {
  test('shows the formality range for versatile items', () => {
    const jeans = { ...item('j', 'Black Jeans', 'bottoms'), attrs: { formality: 2, formalityMax: 5, warmth: 3, colorFamily: 'black' } } as unknown as EngineItem;
    const tee = { ...item('t', 'Graphic Tee', 'tops'), attrs: { formality: 2, warmth: 2, colorFamily: 'white' } } as unknown as EngineItem;
    const c: Candidate = { core: [tee, jeans], footwear: shoe, score: 1, notes: [], signature: 'j|t' };
    const prompt = buildChooserPrompt({ assignments: [asg('2026-11-16', [c])], requirements: { '2026-11-16': req('2026-11-16') }, userGender: null });
    expect(prompt).toContain('[Black Jeans, bottoms, black, Casual to Formal, Medium]');
    expect(prompt).toContain('[Graphic Tee, tops, white, Casual, Light]');
  });

  test('lists the outer layer and bag the option was scored with', () => {
    const tee = { ...item('t', 'Graphic Tee', 'tops'), attrs: { formality: 2, warmth: 2, colorFamily: 'white' } } as unknown as EngineItem;
    const jeans = { ...item('j', 'Black Jeans', 'bottoms'), attrs: { formality: 2, warmth: 3, colorFamily: 'black' } } as unknown as EngineItem;
    const coat = { ...item('c', 'Camel Trench', 'outerwear'), attrs: { formality: 3, warmth: 3, colorFamily: 'brown' } } as unknown as EngineItem;
    const tote = { ...item('b', 'Tan Tote', 'accessories'), attrs: { formality: 2, warmth: 3, colorFamily: 'beige' } } as unknown as EngineItem;
    const c: Candidate = { core: [tee, jeans], footwear: shoe, outerwear: coat, bag: tote, score: 1, notes: [], signature: 'j|t' };
    const prompt = buildChooserPrompt({ assignments: [asg('2026-11-16', [c])], requirements: { '2026-11-16': req('2026-11-16') }, userGender: null });
    expect(prompt).toContain('[Camel Trench, outerwear, brown');
    expect(prompt).toContain('[Tan Tote, accessories, beige');
  });

  test('each option line carries its top notes and the model is told to ground the rationale in them', () => {
    const c: Candidate = {
      ...cand(['a', 'b']),
      notes: ['the tote repeats the black of the jacket', 'the fitted top balances the relaxed jeans', 'a quiet neutral look'],
    };
    const prompt = buildChooserPrompt({ assignments: [asg('2026-11-16', [c])], requirements: { '2026-11-16': req('2026-11-16') }, userGender: null });
    const line = prompt.split('\n').find(l => /^\s+1\. \[/.test(l))!;
    expect(line).toContain('the tote repeats the black of the jacket');
    expect(line).toContain('the fitted top balances the relaxed jeans');
    expect(line).not.toContain('a quiet neutral look');
    expect(prompt).toMatch(/ground .*rationale in .*why it works/i);
  });
});


describe('applyChoices: shoe, bag and outer-layer rotation', () => {
  const boots = item('boots', 'Black Boots', 'footwear');
  const flats = item('flats', 'Flats', 'footwear');
  const bagA = { ...item('bagA', 'Tote', 'accessories'), isBag: true } as EngineItem;
  const coat = item('coat', 'Coat', 'outerwear');
  const c = (core: string, extra: Partial<Candidate> = {}): Candidate => ({
    core: [item(core, `Name ${core}`, 'tops')],
    footwear: flats,
    score: 1,
    notes: [],
    signature: core,
    ...extra,
  });

  it('rejects a choice that puts the same shoes on a third day, falling back to the next valid option', () => {
    const a = [
      asg('d1', [c('a', { footwear: boots })]),
      asg('d2', [c('b', { footwear: boots })]),
      asg('d3', [c('x'), c('y', { footwear: boots }), c('z')]),
    ];
    const out = applyChoices(a, { d3: choice('d3', 2) });
    expect(out[2].pick?.footwear.id).toBe('flats');
    expect(ids(out[2].pick)).toEqual(['z']);
    // The note described the rejected option, so it is not used.
    expect(out[2].rationale).toBeUndefined();
  });

  it('counts saved days: shoes worn twice on saved days cannot be chosen again', () => {
    const a = [asg('d1', [c('x'), c('y', { footwear: boots })])];
    const out = applyChoices(a, { d1: choice('d1', 2) }, { use: {}, signatures: [], footwearUse: { boots: 2 } });
    expect(ids(out[0].pick)).toEqual(['x']);
  });

  it('a bag or outer layer may not be chosen a third time', () => {
    const a = [
      asg('d1', [c('a', { bag: bagA, outerwear: coat })]),
      asg('d2', [c('b', { bag: bagA, outerwear: coat })]),
      asg('d3', [c('x'), c('y', { bag: bagA })]),
      asg('d4', [c('p'), c('q', { outerwear: coat })]),
    ];
    const out = applyChoices(a, { d3: choice('d3', 2), d4: choice('d4', 2) });
    expect(ids(out[2].pick)).toEqual(['x']);
    expect(ids(out[3].pick)).toEqual(['p']);
  });
});
