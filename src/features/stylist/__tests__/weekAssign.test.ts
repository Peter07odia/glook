import { assignWeek } from '../engine/weekAssign';
import type { Candidate } from '../engine/candidates';
import type { EngineItem } from '../engine/engineItem';

const cand = (ids: string[], score: number): Candidate => ({
  core: ids.map((id) => ({ id, category: 'tops' }) as unknown as EngineItem),
  footwear: { id: 'shoe', category: 'footwear' } as unknown as EngineItem,
  score,
  notes: [],
  signature: [...ids].sort().join('|'),
});

const shoe = (id: string) => ({ id, category: 'footwear' }) as unknown as EngineItem;
const candWith = (ids: string[], footwear: string, score: number): Candidate => ({
  ...cand(ids, score),
  footwear: shoe(footwear),
});

const days = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];

describe('assignWeek', () => {
  it('uses a shared top at most twice and falls back to next candidates', () => {
    const candidatesByDate: Record<string, Candidate[]> = {};
    days.forEach((d, i) => {
      // A wide score gap, so the soft repeat penalty never outweighs it: only the hard cap stops top1.
      candidatesByDate[d] = [cand(['top1', `b${i}`], 100), cand([`t${i}`, `c${i}`], 5)];
    });
    const out = assignWeek({ dates: days, candidatesByDate });
    const top1 = out.filter((a) => a.pick!.core.some((c) => c.id === 'top1'));
    expect(top1).toHaveLength(2);
    expect(out.every((a) => a.pick)).toBe(true);
  });

  it('respects preservedUse', () => {
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: { d1: [cand(['top1', 'b'], 10), cand(['t2', 'b2'], 5)] },
      preservedUse: { top1: 2 },
    });
    expect(out[0].pick!.core.map((c) => c.id)).toEqual(['t2', 'b2']);
  });

  it('respects preservedSignatures', () => {
    const c = cand(['a', 'b'], 1);
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: { d1: [c] },
      preservedSignatures: [c.signature],
    });
    expect(out[0].pick).toBeNull();
    expect(out[0].alternatives).toEqual([]);
  });

  it('gives null to the second of two identical single-candidate days', () => {
    const out = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: { d1: [cand(['a', 'b'], 1)], d2: [cand(['a', 'b'], 1)] },
    });
    expect(out[0].pick).not.toBeNull();
    expect(out[1].pick).toBeNull();
  });

  it('assigns the scarcest day first even when later in the week', () => {
    const shared = cand(['a', 'b'], 1);
    const many = [cand(['a', 'b'], 9)];
    for (let i = 0; i < 7; i++) many.push(cand([`x${i}`, `y${i}`], 1));
    const out = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: { d1: many, d2: [shared] },
    });
    expect(out[1].pick).toBe(shared);
    expect(out[0].pick!.signature).not.toBe('a|b');
  });

  it('keeps input date order, caps alternatives at 3, and does not mutate input', () => {
    const list = [1, 2, 3, 4, 5].map((i) => cand([`t${i}`, `b${i}`], 10 - i));
    const copy = [...list];
    const out = assignWeek({ dates: ['d2', 'd1'], candidatesByDate: { d1: list, d2: [cand(['z', 'q'], 1)] } });
    expect(out.map((a) => a.date)).toEqual(['d2', 'd1']);
    expect(out[1].alternatives).toHaveLength(3);
    expect(out[1].pick).toBe(out[1].alternatives[0]);
    expect(list).toEqual(copy);
  });

  it('spreads footwear: a fresh pair beats a slightly better repeated one', () => {
    const candidatesByDate: Record<string, Candidate[]> = {
      d1: [candWith(['a1', 'b1'], 'sneaker', 80), candWith(['a1', 'b1'], 'boot', 75)],
      d2: [candWith(['a2', 'b2'], 'sneaker', 80), candWith(['a2', 'b2'], 'boot', 70)],
    };
    const out = assignWeek({ dates: ['d1', 'd2'], candidatesByDate });
    expect(out[0].pick!.footwear.id).toBe('sneaker');
    // 80 - 15 (sneaker used once) = 65 < 70 for the boot.
    expect(out[1].pick!.footwear.id).toBe('boot');
  });

  it('penalises core items already used this week', () => {
    const candidatesByDate: Record<string, Candidate[]> = {
      d1: [candWith(['top', 'b1'], 's1', 80)],
      d2: [candWith(['top', 'b2'], 's2', 80), candWith(['t3', 'b3'], 's3', 75)],
    };
    const out = assignWeek({ dates: ['d1', 'd2'], candidatesByDate });
    expect(out[1].pick!.signature).toBe('b3|t3');
  });

  it('excludes footwear already used twice when another valid candidate exists', () => {
    const dates = ['d1', 'd2', 'd3'];
    const candidatesByDate: Record<string, Candidate[]> = {
      d1: [candWith(['a1', 'b1'], 'sneaker', 99), candWith(['a1', 'b1'], 'boot', 10)],
      d2: [candWith(['a2', 'b2'], 'sneaker', 99), candWith(['a2', 'b2'], 'boot', 10)],
      d3: [candWith(['a3', 'b3'], 'sneaker', 99), candWith(['a3', 'b3'], 'boot', 10), candWith(['a4', 'b4'], 'sneaker', 99)],
    };
    const out = assignWeek({ dates, candidatesByDate });
    expect(out.map(a => a.pick!.footwear.id)).toEqual(['sneaker', 'sneaker', 'boot']);
    expect(out[2].alternatives.every(c => c.footwear.id !== 'sneaker')).toBe(true);
  });

  it('keeps a twice-used pair when it is the only valid option', () => {
    const only = (i: number) => [candWith([`a${i}`, `b${i}`], 'sneaker', 50)];
    const out = assignWeek({ dates: ['d1', 'd2', 'd3'], candidatesByDate: { d1: only(1), d2: only(2), d3: only(3) } });
    expect(out.map(a => a.pick?.footwear.id)).toEqual(['sneaker', 'sneaker', 'sneaker']);
  });

  it('counts preserved footwear toward the spread', () => {
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: { d1: [candWith(['a', 'b'], 'sneaker', 80), candWith(['a', 'b'], 'boot', 70)] },
      preservedFootwearUse: { sneaker: 1 },
    });
    expect(out[0].pick!.footwear.id).toBe('boot');
  });

  it('orders alternatives by adjusted score, ties by signature then footwear id', () => {
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: {
        d1: [candWith(['x', 'y'], 'z-shoe', 50), candWith(['x', 'y'], 'a-shoe', 50), candWith(['a', 'b'], 'm-shoe', 50)],
      },
    });
    expect(out[0].alternatives.map(c => `${c.signature}/${c.footwear.id}`)).toEqual([
      'a|b/m-shoe',
      'x|y/a-shoe',
      'x|y/z-shoe',
    ]);
  });
});

describe('assignWeek alternatives and scarcity', () => {
  it('lists distinct cores first, then shoe variants of the same core', () => {
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: {
        d1: [candWith(['a', 'b'], 's1', 90), candWith(['a', 'b'], 's2', 89), candWith(['a', 'b'], 's3', 88), candWith(['c', 'd'], 's4', 50)],
      },
    });
    expect(out[0].alternatives.map(c => `${c.signature}/${c.footwear.id}`)).toEqual(['a|b/s1', 'c|d/s4', 'a|b/s2']);
    expect(out[0].pick!.footwear.id).toBe('s1');
  });

  it('counts distinct core signatures, not shoe variants, when choosing the scarcest day', () => {
    // d1 has one core in three shoes; d2 has two cores. d1 is scarcer and must go first.
    const out = assignWeek({
      dates: ['d2', 'd1'],
      candidatesByDate: {
        d1: [candWith(['x', 'y'], 's1', 50), candWith(['x', 'y'], 's2', 50), candWith(['x', 'y'], 's3', 50)],
        d2: [candWith(['x', 'y'], 's4', 90), candWith(['p', 'q'], 's5', 40)],
      },
    });
    expect(out[1].pick!.signature).toBe('x|y');
    expect(out[0].pick!.signature).toBe('p|q');
  });

  it('penalises a recipe already used this week by 6 per prior use; free is never penalised', () => {
    const withRecipe = (ids: string[], score: number, recipe: Candidate['recipe']): Candidate => ({
      ...candWith(ids, `shoe-${ids[0]}`, score),
      recipe,
    });
    // d1 is scarcest (one core), so it is assigned first and uses the tonal recipe.
    const out = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: {
        d1: [withRecipe(['a1', 'b1'], 50, 'tonal-monochrome')],
        d2: [withRecipe(['a2', 'b2'], 50, 'tonal-monochrome'), withRecipe(['a3', 'b3'], 45, 'knit-skirt')],
      },
    });
    expect(out[1].pick!.recipe).toBe('knit-skirt');

    const narrow = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: {
        d1: [withRecipe(['a1', 'b1'], 50, 'tonal-monochrome')],
        d2: [withRecipe(['a2', 'b2'], 50, 'tonal-monochrome'), withRecipe(['a3', 'b3'], 43, 'knit-skirt')],
      },
    });
    expect(narrow[1].pick!.recipe).toBe('tonal-monochrome');

    const free = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: {
        d1: [withRecipe(['a1', 'b1'], 50, 'free')],
        d2: [withRecipe(['a2', 'b2'], 50, 'free'), withRecipe(['a3', 'b3'], 49, 'knit-skirt')],
      },
    });
    expect(free[1].pick!.recipe).toBe('free');
  });

  it('counts recipes on saved days', () => {
    const out = assignWeek({
      dates: ['d1'],
      candidatesByDate: {
        d1: [
          { ...candWith(['a2', 'b2'], 's1', 50), recipe: 'co-ord' },
          { ...candWith(['a3', 'b3'], 's2', 40), recipe: 'knit-skirt' },
        ],
      },
      preservedRecipeUse: { 'co-ord': 2 },
    });
    expect(out[0].pick!.recipe).toBe('knit-skirt');
  });

  it('penalises a bag already carried this week, saved days included', () => {
    const bagged = (ids: string[], score: number, bag: string): Candidate => ({
      ...candWith(ids, `shoe-${ids[0]}`, score),
      bag: { id: bag, category: 'accessories', isBag: true } as unknown as EngineItem,
    });
    const out = assignWeek({
      dates: ['d1', 'd2'],
      candidatesByDate: {
        d1: [bagged(['a1', 'b1'], 50, 'tote')],
        d2: [bagged(['a2', 'b2'], 50, 'tote'), bagged(['a3', 'b3'], 45, 'clutch')],
      },
    });
    expect(out[1].pick!.bag!.id).toBe('clutch');
    const saved = assignWeek({
      dates: ['d1'],
      candidatesByDate: { d1: [bagged(['a2', 'b2'], 50, 'tote'), bagged(['a3', 'b3'], 45, 'clutch')] },
      preservedBagUse: { tote: 1 },
    });
    expect(saved[0].pick!.bag!.id).toBe('clutch');
  });

  it('caps weekly uses by category: bottoms three times, sets twice', () => {
    const piece = (id: string, category: string) => ({ id, category }) as unknown as EngineItem;
    const outfitOf = (core: EngineItem[], score: number, n: number): Candidate => ({
      core,
      footwear: shoe(`shoe${n}`),
      score,
      notes: [],
      signature: core.map((i) => i.id).sort().join('|'),
    });
    const candidatesByDate: Record<string, Candidate[]> = {};
    days.forEach((d, i) => {
      candidatesByDate[d] = [
        outfitOf([piece(`t${i}`, 'tops'), piece('jeans', 'bottoms')], 100, i),
        // A set over a different top each day, so only the cap (not the signature rule) limits it.
        outfitOf([piece('set', 'outfit_set'), piece(`s${i}`, 'tops')], 90, i),
        outfitOf([piece(`x${i}`, 'tops'), piece(`y${i}`, 'bottoms')], 1, i),
      ];
    });
    const out = assignWeek({ dates: days, candidatesByDate });
    const usesOf = (id: string) => out.filter((a) => a.pick!.core.some((c) => c.id === id)).length;
    expect(usesOf('jeans')).toBe(3);
    expect(usesOf('set')).toBe(2);
  });

  it('penalises outerwear already worn this week: 3 coats over 5 cold days, none more than twice', () => {
    const coat = (id: string) => ({ id, category: 'outerwear' }) as unknown as EngineItem;
    const dates5 = days.slice(0, 5);
    const candidatesByDate: Record<string, Candidate[]> = {};
    dates5.forEach((d, i) => {
      // Coat A is always the best-scoring layer; B and C trail by a few points.
      candidatesByDate[d] = ['a', 'b', 'c'].map((c, k) => ({
        ...candWith([`t${i}${c}`, `b${i}${c}`], `shoe${i}${c}`, 50 - 4 * k),
        outerwear: coat(`coat-${c}`),
      }));
    });
    const out = assignWeek({ dates: dates5, candidatesByDate });
    const uses = new Map<string, number>();
    for (const a of out) uses.set(a.pick!.outerwear!.id, (uses.get(a.pick!.outerwear!.id) ?? 0) + 1);
    expect(Math.max(...uses.values())).toBeLessThanOrEqual(2);
  });
});
