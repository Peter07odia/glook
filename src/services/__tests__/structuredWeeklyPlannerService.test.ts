const mockStructuredGenerate = jest.fn();

jest.mock('../ai/base/GeminiService', () => ({
  GeminiService: jest.fn(() => ({
    generateStructuredSingleTurn: (...args: unknown[]) => mockStructuredGenerate(...args),
  })),
}));

import { StructuredWeeklyPlannerService } from '../structuredWeeklyPlannerService';

const wardrobe = [
  { id: 'top-1', name: 'Shell', image_url: 'top.jpg', source_type: 'user_upload', category_type: 'tops' },
  { id: 'bottom-1', name: 'Trouser', image_url: 'bottom.jpg', source_type: 'user_upload', category_type: 'bottoms' },
  { id: 'shoe-1', name: 'Slingback', image_url: 'shoe.jpg', source_type: 'search', category_type: 'footwear' },
  { id: 'shoe-2', name: 'Pointed Pump', image_url: 'pump.jpg', source_type: 'search', category_type: 'footwear' },
] as any;

describe('StructuredWeeklyPlannerService', () => {
  it('disables Gemini thinking in the default generator so plans return promptly', async () => {
    mockStructuredGenerate.mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService();

    await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
    });

    expect(mockStructuredGenerate).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.any(String),
      expect.any(Number),
      expect.objectContaining({ thinkingConfig: { thinkingBudget: 0 } }),
    );
  });

  it('keeps approved days and asks Gemini only for unplanned dates', async () => {
    const generate = jest.fn().mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService({ generate });
    const preserved = {
      '2026-06-29': {
        name: 'Approved Monday',
        createdAt: 1,
        items: [{ id: 'top-1', name: 'Shell', source: 'wardrobe', wardrobeItemId: 'top-1', category: 'tops' }],
      },
    } as any;

    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
      preservedOutfits: preserved,
    });

    expect(result.days.find(day => day.date === '2026-06-29')?.outfit.name).toBe('Approved Monday');
    expect(generate.mock.calls[0][0]).not.toContain('2026-06-29"');
    expect(generate.mock.calls[0][0]).toContain('2026-06-30');
  });

  it('instructs Gemini to use owned wardrobe items only and never suggest (strict planner rule)', async () => {
    const generate = jest.fn().mockResolvedValue({ days: [] });
    const service = new StructuredWeeklyPlannerService({ generate });

    await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
    });

    const prompt = generate.mock.calls[0][0] as string;
    // The planner is the strict mode: owned items only, no shopping suggestions.
    expect(prompt).toMatch(/owned items first and only/i);
    expect(prompt).toMatch(/never invent (an id, item, or )?shopping suggestion/i);
    expect(prompt).toMatch(/outfit_set is one coordinated top-and-bottom look/i);
    expect(prompt).toMatch(/outerwear.*may be paired with a dress/i);
  });

  it('never mutates approved outfits while enforcing repetition on new days', async () => {
    const approvedOutfit = {
      name: 'Approved',
      createdAt: 1,
      items: [
        { id: 'top-1', name: 'Shell', source: 'wardrobe', wardrobeItemId: 'top-1', category: 'tops' },
        { id: 'bottom-1', name: 'Trouser', source: 'wardrobe', wardrobeItemId: 'bottom-1', category: 'bottoms' },
        { id: 'shoe-1', name: 'Slingback', source: 'wardrobe', wardrobeItemId: 'shoe-1', category: 'footwear' },
      ],
    } as any;
    const service = new StructuredWeeklyPlannerService({ generate: jest.fn().mockResolvedValue({ days: [] }) });
    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
      preservedOutfits: {
        '2026-06-29': approvedOutfit,
        '2026-06-30': approvedOutfit,
        '2026-07-01': approvedOutfit,
      },
    });

    expect(result.days.slice(0, 3).every(day => day.outfit.items.length === 3)).toBe(true);
  });

  it('rejects unknown IDs and preserves an honest incomplete outfit', async () => {
    const service = new StructuredWeeklyPlannerService({
      generate: jest.fn().mockResolvedValue({
        days: [{
          date: '2026-06-29',
          name: 'Monday',
          itemRefs: [
            { wardrobeItemId: 'top-1', category: 'tops' },
            { wardrobeItemId: 'not-owned', category: 'footwear' },
          ],
        }],
      }),
    });

    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
    });
    const monday = result.days.find(day => day.date === '2026-06-29')!;

    expect(monday.outfit.items.map(item => item.wardrobeItemId)).toEqual(['top-1']);
    expect(monday.outfit.missingSlots).toEqual(['bottoms', 'shoes']);
  });

  it('runs visual review for a complete outfit and applies rationale afterward', async () => {
    const review = jest.fn().mockResolvedValue({
      accepted: true,
      score: 0.9,
      issues: [],
      rationale: 'The proportions and neutral palette work together.',
    });
    const service = new StructuredWeeklyPlannerService({
      generate: jest.fn().mockResolvedValue({
        days: [{
          date: '2026-06-29',
          name: 'Monday',
          rationale: 'This early rationale must be ignored.',
          itemRefs: [
            { wardrobeItemId: 'top-1', category: 'tops' },
            { wardrobeItemId: 'bottom-1', category: 'bottoms' },
            { wardrobeItemId: 'shoe-1', category: 'footwear' },
          ],
        }],
      }),
      review,
    });

    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'business-casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
    });

    expect(review).toHaveBeenCalledTimes(1);
    expect(result.days[0].outfit.rationale).toBe('The proportions and neutral palette work together.');
  });

  it('can skip image review so the mobile planner returns promptly from saved wardrobe details', async () => {
    const review = jest.fn();
    const service = new StructuredWeeklyPlannerService({
      generate: jest.fn().mockResolvedValue({
        days: [{
          date: '2026-06-29',
          name: 'Monday',
          itemRefs: [
            { wardrobeItemId: 'top-1', category: 'tops' },
            { wardrobeItemId: 'bottom-1', category: 'bottoms' },
            { wardrobeItemId: 'shoe-1', category: 'footwear' },
          ],
        }],
      }),
      review,
    });

    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'business-casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
      visualReviewLimit: 0,
    });

    expect(review).not.toHaveBeenCalled();
    expect(result.days[0].outfit.rationale).toMatch(/saved wardrobe details/i);
  });

  it('uses visual issue feedback to correct only the weak outfit slot', async () => {
    const initial = {
      date: '2026-06-29',
      name: 'Monday',
      itemRefs: [
        { wardrobeItemId: 'top-1', category: 'tops' },
        { wardrobeItemId: 'bottom-1', category: 'bottoms' },
        { wardrobeItemId: 'shoe-1', category: 'footwear' },
      ],
    };
    const corrected = {
      ...initial,
      itemRefs: [
        { wardrobeItemId: 'top-1', category: 'tops' },
        { wardrobeItemId: 'bottom-1', category: 'bottoms' },
        { wardrobeItemId: 'shoe-2', category: 'footwear' },
      ],
    };
    const generate = jest.fn()
      .mockResolvedValueOnce({ days: [initial] })
      .mockResolvedValueOnce({ days: [corrected] });
    const review = jest.fn()
      .mockResolvedValueOnce({
        accepted: false,
        score: 0.51,
        issues: ['footwear_formality_mismatch'],
        rationale: 'The shoes are too casual.',
      })
      .mockResolvedValueOnce({
        accepted: true,
        score: 0.91,
        issues: [],
        rationale: 'The pointed pump completes the polished look.',
      });
    const service = new StructuredWeeklyPlannerService({ generate, review });

    const result = await service.plan({
      wardrobeItems: wardrobe,
      context: { dressCode: 'business-casual', events: [], travel: [], special: [] },
      startDate: new Date(2026, 5, 29),
    });

    expect(generate.mock.calls[1][0]).toContain('footwear_formality_mismatch');
    expect(generate.mock.calls[1][0]).toContain('Preserve compatible current items');
    expect(result.days[0].outfit.items.map(item => item.wardrobeItemId)).toContain('shoe-2');
    expect(result.days[0].outfit.rationale).toBe('The pointed pump completes the polished look.');
  });
});
