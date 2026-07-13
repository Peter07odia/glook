import { StructuredWeeklyPlannerService } from '../structuredWeeklyPlannerService';

const wardrobe = [
  { id: 'top-1', name: 'Shell', image_url: 'top.jpg', source_type: 'user_upload', category_type: 'tops' },
  { id: 'bottom-1', name: 'Trouser', image_url: 'bottom.jpg', source_type: 'user_upload', category_type: 'bottoms' },
  { id: 'shoe-1', name: 'Slingback', image_url: 'shoe.jpg', source_type: 'search', category_type: 'footwear' },
] as any;

describe('StructuredWeeklyPlannerService', () => {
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
});
