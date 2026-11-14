import { keepSavedLook, markDaySaved, replaceDayWithDraft, saveAllDates } from '../weeklyPlanDrafts';
import type { WeeklyPlanData } from '../types';
import type { PlannedOutfit } from '../../planner/types';

const look = (name: string): PlannedOutfit => ({
  name,
  items: [{ id: `${name}-top`, name: `${name} top`, source: 'wardrobe', category: 'tops' }],
  createdAt: 1,
});

const data: WeeklyPlanData = {
  outfits: { '2026-11-16': look('Mon'), '2026-11-17': look('Tue'), '2026-11-18': look('Wed') },
  savedDays: { '2026-11-16': true },
};

describe('weekly plan drafts over saved days', () => {
  it('a draft over a saved day keeps the saved look to restore', () => {
    const next = replaceDayWithDraft(data, '2026-11-16', look('Mon2'));
    expect(next.outfits['2026-11-16'].name).toBe('Mon2');
    expect(next.savedDays['2026-11-16']).toBe(false);
    expect(next.savedOutfits?.['2026-11-16'].name).toBe('Mon');
    // A second try keeps the original saved look, not the first draft.
    const again = replaceDayWithDraft(next, '2026-11-16', look('Mon3'));
    expect(again.savedOutfits?.['2026-11-16'].name).toBe('Mon');
  });

  it('a draft over an unsaved day keeps nothing', () => {
    const next = replaceDayWithDraft(data, '2026-11-17', look('Tue2'));
    expect(next.savedOutfits?.['2026-11-17']).toBeUndefined();
    expect(next.savedDays['2026-11-17']).toBe(false);
  });

  it('"Keep saved look" restores the saved outfit and marks the day saved', () => {
    const restored = keepSavedLook(replaceDayWithDraft(data, '2026-11-16', look('Mon2')), '2026-11-16');
    expect(restored.outfits['2026-11-16'].name).toBe('Mon');
    expect(restored.savedDays['2026-11-16']).toBe(true);
    expect(restored.savedOutfits?.['2026-11-16']).toBeUndefined();
    expect(keepSavedLook(data, '2026-11-17')).toBe(data);
  });

  it('Save all skips a saved day showing a draft until that day is saved explicitly', () => {
    const drafted = replaceDayWithDraft(data, '2026-11-16', look('Mon2'));
    expect(saveAllDates(drafted)).toEqual(['2026-11-17', '2026-11-18']);
    const saved = markDaySaved(drafted, '2026-11-16');
    expect(saved.savedDays['2026-11-16']).toBe(true);
    expect(saved.savedOutfits?.['2026-11-16']).toBeUndefined();
    expect(saveAllDates(saved)).toEqual(['2026-11-17', '2026-11-18']);
  });
});
