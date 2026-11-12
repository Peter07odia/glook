import { countUnplannedDays, plannableOutfits, unsavedPlannableDates } from '../engine/planWeek';
import type { OutfitItem, PlannedOutfit, WeeklyPlanDraftDay } from '../../planner/types';

const piece = (id: string): OutfitItem => ({ id, name: id, source: 'wardrobe', category: 'tops' });
const outfit = (name: string, items: OutfitItem[], extra: Partial<PlannedOutfit> = {}): PlannedOutfit => ({
  name,
  items,
  createdAt: 1,
  ...extra,
});
const day = (date: string, o: PlannedOutfit): WeeklyPlanDraftDay => ({ date, outfit: o });

describe('countUnplannedDays', () => {
  it('counts gap days and rotation-emptied days, but not uniform or planned days', () => {
    const days = [
      day('2026-11-16', outfit('Work look', [piece('t1')])),
      day('2026-11-17', outfit('Work look', [], { missingSlots: ['shoes'] })),
      // Rotation-emptied: no items and no missingSlots.
      day('2026-11-18', outfit('Work look', [], { rationale: 'already planned twice' })),
      day('2026-11-19', outfit('Uniform day', [])),
    ];
    expect(countUnplannedDays(days)).toBe(2);
  });

  it('is zero for a fully planned week', () => {
    expect(countUnplannedDays([day('2026-11-16', outfit('Look', [piece('t1')]))])).toBe(0);
  });
});

describe('plannableOutfits', () => {
  it('keeps only outfits with items', () => {
    const full = outfit('Look', [piece('t1')]);
    const result = plannableOutfits({
      '2026-11-16': full,
      '2026-11-17': outfit('Work look', []),
      '2026-11-18': outfit('Uniform day', []),
      '2026-11-19': undefined,
    });
    expect(result).toEqual({ '2026-11-16': full });
  });
});

describe('unsavedPlannableDates', () => {
  it('lists dates with items that are not saved yet, in date order', () => {
    const outfits = {
      '2026-11-18': outfit('Look', [piece('t3')]),
      '2026-11-16': outfit('Look', [piece('t1')]),
      '2026-11-17': outfit('Look', [piece('t2')]),
      '2026-11-19': outfit('Uniform day', []),
    };
    expect(unsavedPlannableDates(outfits, { '2026-11-17': true })).toEqual(['2026-11-16', '2026-11-18']);
    expect(
      unsavedPlannableDates(outfits, { '2026-11-16': true, '2026-11-17': true, '2026-11-18': true }),
    ).toEqual([]);
  });
});
