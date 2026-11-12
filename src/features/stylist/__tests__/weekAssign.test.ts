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

const days = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];

describe('assignWeek', () => {
  it('uses a shared top at most twice and falls back to next candidates', () => {
    const candidatesByDate: Record<string, Candidate[]> = {};
    days.forEach((d, i) => {
      candidatesByDate[d] = [cand(['top1', `b${i}`], 10), cand([`t${i}`, `c${i}`], 5)];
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
});
