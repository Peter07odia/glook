import { buildDayDirectionPrompt, cleanDirection, planAgreedDay, proposeDayDirection } from '../dayDirection';
import { applyDayContextText, createDayContextSession, selectDayContextPill } from '../dayPlanningContext';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const saved = (id: string, name: string, category: string, warmth: number, formality: number, subCategory = ''): SavedWardrobeItem =>
  ({
    id,
    membership_id: `m-${id}`,
    is_favorite: false,
    name,
    image_url: `https://example.test/${id}.jpg`,
    source_type: 'search',
    category_type: category,
    style_attributes: {
      categorization: {
        status: 'complete',
        categoryType: category,
        detectedSubCategory: subCategory,
        colors: { primary: 'black' },
        stylist: { formality, formalityMax: formality + 1, warmth, colorFamily: 'black' },
      },
    },
  }) as unknown as SavedWardrobeItem;

const WARDROBE = [
  saved('dress', 'Satin Midi Dress', 'dresses', 3, 4),
  saved('boots', 'Leather Knee Boots', 'footwear', 4, 3),
  saved('sandals', 'Strappy Heeled Sandals', 'footwear', 1, 4, 'heeled sandals'),
  saved('coat', 'Wool Coat', 'outerwear', 4, 4),
];
const COLD = { tempHighF: 45, tempLowF: 34, chanceOfRain: 10, condition: 'Cloudy' };
// 2026-11-17 is a Tuesday.
const dressyDinner = selectDayContextPill(selectDayContextPill(createDayContextSession('2026-11-17'), 'dinner'), 'dressy');

describe('buildDayDirectionPrompt', () => {
  it('tells Gem the day, the occasion, the vibe, the weather and what the user said', () => {
    const typed = applyDayContextText(selectDayContextPill(dressyDinner, 'tell-me'), 'my anniversary');
    const prompt = buildDayDirectionPrompt({ session: typed, wardrobeItems: WARDROBE, userGender: 'female', weather: COLD });
    expect(prompt).toMatch(/Tuesday, November 17/);
    expect(prompt).toMatch(/dinner/);
    expect(prompt).toMatch(/dressy/);
    expect(prompt).toMatch(/my anniversary/);
    expect(prompt).toMatch(/40°F/);
  });

  it('lists only pieces that suit the day, so Gem never suggests sandals in the cold', () => {
    const prompt = buildDayDirectionPrompt({ session: dressyDinner, wardrobeItems: WARDROBE, userGender: 'female', weather: COLD });
    expect(prompt).toMatch(/Satin Midi Dress/);
    expect(prompt).toMatch(/Leather Knee Boots/);
    expect(prompt).toMatch(/Wool Coat/);
    expect(prompt).not.toMatch(/Strappy Heeled Sandals/);
  });
});

describe('cleanDirection', () => {
  it('keeps one short message that ends by asking', () => {
    expect(cleanDirection('  Love it!   A satin midi with boots.  ')).toBe('Love it! A satin midi with boots. Sound good?');
    expect(cleanDirection('A satin midi with boots, how does that sound?')).toBe('A satin midi with boots, how does that sound?');
    expect(cleanDirection('')).toBeNull();
    expect(cleanDirection('x'.repeat(600))).toBeNull();
  });
});

describe('proposeDayDirection', () => {
  const args = { session: dressyDinner, wardrobeItems: WARDROBE, userGender: 'female' as const, weather: COLD };

  it('returns what Gem wrote and the exact pieces it means, by their list refs', async () => {
    let prompt = '';
    const generate = jest.fn(async (p: string) => {
      prompt = p;
      const ref = (name: string) => new RegExp(`(P\\d+)\\. ${name}`).exec(p)![1];
      return {
        message: 'Ooh, your satin midi with the knee boots and the wool coat. Like it?',
        pieces: [ref('Satin Midi Dress'), ref('Leather Knee Boots'), ref('Wool Coat'), 'P99'],
      };
    });
    const result = await proposeDayDirection(args, generate);
    expect(prompt).toMatch(/P1\. /);
    expect(result.message).toBe('Ooh, your satin midi with the knee boots and the wool coat. Like it?');
    // Unknown refs are dropped.
    expect(result.itemIds.sort()).toEqual(['boots', 'coat', 'dress']);
  });

  it('falls back to a warm scripted line, with no pieces promised, when the model fails', async () => {
    const generate = jest.fn(async () => { throw new Error('network'); });
    const result = await proposeDayDirection(args, generate);
    expect(result.message).toMatch(/dinner/);
    expect(result.message).toMatch(/\?$/);
    expect(result.itemIds).toEqual([]);
  });
});

describe('planAgreedDay', () => {
  const outfitOf = (ids: string[]) => ({ outfit: { name: 'x', createdAt: 0, items: ids.map(id => ({ id, wardrobeItemId: id, name: id })) } }) as any;

  it('builds the day around every agreed piece when it can', async () => {
    const plan = jest.fn(async (must: string[]) => outfitOf([...must, 'bag']));
    const result = await planAgreedDay({ agreedIds: ['dress', 'boots', 'coat'], coreIds: ['dress'], plan });
    expect(plan).toHaveBeenCalledTimes(1);
    expect(plan).toHaveBeenCalledWith(['dress', 'boots', 'coat']);
    expect(result.missingIds).toEqual([]);
  });

  it('keeps the main piece when the full idea cannot be built, and says what is missing', async () => {
    const plan = jest.fn(async (must: string[]) => (must.includes('coat') ? outfitOf([]) : outfitOf([...must, 'heels'])));
    const result = await planAgreedDay({ agreedIds: ['dress', 'boots', 'coat'], coreIds: ['dress'], plan });
    expect(plan.mock.calls.map(c => c[0])).toEqual([['dress', 'boots', 'coat'], ['dress']]);
    expect(result.missingIds).toEqual(['boots', 'coat']);
  });

  it('plans freely when nothing was agreed', async () => {
    const plan = jest.fn(async () => outfitOf(['a', 'b']));
    const result = await planAgreedDay({ agreedIds: [], coreIds: [], plan });
    expect(plan).toHaveBeenCalledWith([]);
    expect(result.missingIds).toEqual([]);
  });
});
