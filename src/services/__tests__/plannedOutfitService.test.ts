import type { PlannedOutfit } from '../../features/planner/types';
import { plannedOutfitService } from '../plannedOutfitService';

const mockUpsert = jest.fn();
const mockSelect = jest.fn();
const mockSingle = jest.fn();
const mockFetchSelect = jest.fn();
const mockFetchEq = jest.fn();
const mockFrom = jest.fn((_table: string) => ({
  upsert: mockUpsert,
  select: mockFetchSelect,
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

jest.mock('../widgetBridge', () => ({
  reloadDailyFitWidget: jest.fn(),
  setDailyFitWidgetSnapshot: jest.fn(),
}));

const outfit: PlannedOutfit = {
  name: 'Rainy Smart',
  createdAt: 1782460000000,
  weatherNote: '54°F · light rain',
  items: [
    {
      id: 'shirt-1',
      name: 'Oxford shirt',
      source: 'wardrobe',
      image: 'https://img.example/shirt.png',
      wardrobeItemId: 'wardrobe-shirt-1',
      category: 'tops',
    },
    {
      id: 'trouser-1',
      name: 'Trousers',
      source: 'wardrobe',
      wardrobeItemId: 'wardrobe-trouser-1',
      category: 'bottoms',
    },
    {
      id: 'shoe-1',
      name: 'Loafers',
      source: 'wardrobe',
      wardrobeItemId: 'wardrobe-shoe-1',
      category: 'footwear',
    },
  ],
};

describe('plannedOutfitService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUpsert.mockReturnValue({ select: mockSelect });
    mockSelect.mockReturnValue({ single: mockSingle });
    mockSingle.mockResolvedValue({ data: { id: 'planned-1' }, error: null });
  });

  it('upserts an approved outfit with a computed widget generation time', async () => {
    await plannedOutfitService.upsertApprovedOutfit({
      userId: 'user-1',
      dateKey: '2026-06-26',
      outfit,
      timezone: 'America/Toronto',
      widgetTryOnEnabled: true,
      now: new Date('2026-06-25T15:00:00.000Z'),
    });

    expect(mockFrom).toHaveBeenCalledWith('planned_outfits');
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        date: '2026-06-26',
        timezone: 'America/Toronto',
        widget_tryon_enabled: true,
        scheduled_generation_at: '2026-06-26T10:00:00.000Z',
        outfit_snapshot: expect.objectContaining({ name: outfit.name }),
      }),
      { onConflict: 'user_id,date' }
    );
    expect(mockSelect).toHaveBeenCalledWith('*');
    expect(mockSingle).toHaveBeenCalled();
  });

  it('does not schedule an incomplete core outfit', async () => {
    await plannedOutfitService.upsertApprovedOutfit({
      userId: 'user-1',
      dateKey: '2026-06-26',
      outfit: { ...outfit, items: outfit.items.slice(0, 1) },
      timezone: 'America/Toronto',
      widgetTryOnEnabled: true,
      now: new Date('2026-06-25T15:00:00.000Z'),
    });

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ widget_tryon_enabled: false }),
      { onConflict: 'user_id,date' },
    );
  });

  describe('fetchPlannedOutfits', () => {
    beforeEach(() => {
      mockFetchSelect.mockReturnValue({ eq: mockFetchEq });
    });

    it('maps cloud rows into normalized planned days keyed by date', async () => {
      mockFetchEq.mockResolvedValue({
        data: [
          { date: '2026-06-28', outfit_snapshot: outfit },
          { date: '2026-07-01', outfit_snapshot: { ...outfit, name: 'Sunday Brunch' } },
        ],
        error: null,
      });

      const days = await plannedOutfitService.fetchPlannedOutfits('user-1');

      expect(mockFrom).toHaveBeenCalledWith('planned_outfits');
      expect(mockFetchSelect).toHaveBeenCalledWith('date, outfit_snapshot');
      expect(mockFetchEq).toHaveBeenCalledWith('user_id', 'user-1');
      expect(Object.keys(days).sort()).toEqual(['2026-06-28', '2026-07-01']);
      expect(days['2026-06-28']).toEqual(
        expect.objectContaining({
          date: '2026-06-28',
          outfit: expect.objectContaining({ name: 'Rainy Smart' }),
        }),
      );
      expect(days['2026-07-01'].outfit?.name).toBe('Sunday Brunch');
    });

    it('returns an empty map when Supabase errors so the calendar can fall back to local', async () => {
      mockFetchEq.mockResolvedValue({ data: null, error: { message: 'network down' } });

      const days = await plannedOutfitService.fetchPlannedOutfits('user-1');

      expect(days).toEqual({});
    });
  });

  it('surfaces Supabase errors to callers', async () => {
    mockSingle.mockResolvedValue({ data: null, error: { message: 'row denied' } });

    await expect(
      plannedOutfitService.upsertApprovedOutfit({
        userId: 'user-1',
        dateKey: '2026-06-26',
        outfit,
        timezone: 'America/Toronto',
        widgetTryOnEnabled: false,
        now: new Date('2026-06-25T15:00:00.000Z'),
      })
    ).rejects.toThrow('Failed to save planned outfit: row denied');
  });
});
