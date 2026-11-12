import type { PlannedDay, PlannedOutfit, WornStatus } from '../types';
import { recentlyWornItemIds, shouldAskWear, withoutWearAnswer } from '../wearPrompt';

const TODAY = '2026-11-20';

const outfit = (ids: string[], wornStatus?: WornStatus): PlannedOutfit => ({
  name: 'Look',
  createdAt: 1,
  wornStatus,
  items: ids.map(id => ({ id, name: id, source: 'wardrobe' as const })),
});

const day = (date: string, o?: PlannedOutfit): PlannedDay => ({ date, outfit: o });

describe('shouldAskWear', () => {
  it('asks for today', () => {
    expect(shouldAskWear(day(TODAY, outfit(['a'])), TODAY)).toBe(true);
  });
  it('asks up to 6 days back', () => {
    expect(shouldAskWear(day('2026-11-14', outfit(['a'])), TODAY)).toBe(true);
  });
  it('does not ask 7 days back', () => {
    expect(shouldAskWear(day('2026-11-13', outfit(['a'])), TODAY)).toBe(false);
  });
  it('does not ask for tomorrow', () => {
    expect(shouldAskWear(day('2026-11-21', outfit(['a'])), TODAY)).toBe(false);
  });
  it('does not ask when already answered', () => {
    expect(shouldAskWear(day(TODAY, outfit(['a'], 'worn')), TODAY)).toBe(false);
  });
  it('does not ask for an empty outfit or no outfit', () => {
    expect(shouldAskWear(day(TODAY, outfit([])), TODAY)).toBe(false);
    expect(shouldAskWear(day(TODAY), TODAY)).toBe(false);
  });
});

describe('recentlyWornItemIds', () => {
  it('excludes skipped and changed outfits', () => {
    const days = {
      '2026-11-19': day('2026-11-19', outfit(['worn-1'], 'worn')),
      '2026-11-18': day('2026-11-18', outfit(['skip-1'], 'skipped')),
      '2026-11-17': day('2026-11-17', outfit(['chg-1'], 'changed')),
    };
    expect(recentlyWornItemIds(days, TODAY)).toEqual(['worn-1']);
  });
  it('excludes dates 22 days ago and future dates, includes day 21 and today', () => {
    const days = {
      '2026-10-29': day('2026-10-29', outfit(['old'])),
      '2026-10-30': day('2026-10-30', outfit(['edge'])),
      '2026-11-20': day('2026-11-20', outfit(['now'])),
      '2026-11-21': day('2026-11-21', outfit(['future'])),
    };
    expect(recentlyWornItemIds(days, TODAY).sort()).toEqual(['edge', 'now']);
  });
  it('includes unanswered past days, prefers wardrobeItemId, dedupes', () => {
    const o = outfit(['x', 'y']);
    o.items[0].wardrobeItemId = 'w-x';
    const days = {
      '2026-11-19': day('2026-11-19', o),
      '2026-11-18': day('2026-11-18', outfit(['y'])),
    };
    expect(recentlyWornItemIds(days, TODAY).sort()).toEqual(['w-x', 'y']);
  });
});

describe('withoutWearAnswer', () => {
  it('drops wornStatus so local state matches the reset cloud row', () => {
    const edited = withoutWearAnswer(outfit(['a'], 'worn'));
    expect('wornStatus' in edited).toBe(false);
    expect(edited.items.map(i => i.id)).toEqual(['a']);
    expect(shouldAskWear(day(TODAY, edited), TODAY)).toBe(true);
  });
  it('leaves an unanswered outfit unchanged', () => {
    const plain: PlannedOutfit = { name: 'Look', createdAt: 1, items: [] };
    expect(withoutWearAnswer(plain)).toEqual(plain);
  });
});
