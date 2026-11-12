import type { PlannedOutfit } from '../../features/planner/types';
import { plannedOutfitService } from '../plannedOutfitService';

const mockUpsert = jest.fn();
const mockSelect = jest.fn();
const mockSingle = jest.fn();
const mockFetchSelect = jest.fn();
const mockFetchEq = jest.fn();
const mockUpdate = jest.fn();
const mockUpdateEqUser = jest.fn();
const mockUpdateEqDate = jest.fn();
const mockStatePlannedEqUser = jest.fn();
const mockStatePlannedEqDate = jest.fn();
const mockStatePlannedSingle = jest.fn();
const mockStateJobEqPlanned = jest.fn();
const mockStateJobEqVersion = jest.fn();
const mockStateJobSingle = jest.fn();
const mockFrom = jest.fn((_table: string) => ({
  upsert: mockUpsert,
  select: mockFetchSelect,
  update: mockUpdate,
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
      image: 'https://img.example/trousers.png',
      wardrobeItemId: 'wardrobe-trouser-1',
      category: 'bottoms',
    },
    {
      id: 'shoe-1',
      name: 'Loafers',
      source: 'wardrobe',
      image: 'https://img.example/shoes.png',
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
    mockUpdate.mockReturnValue({ eq: mockUpdateEqUser });
    mockUpdateEqUser.mockReturnValue({ eq: mockUpdateEqDate });
    mockUpdateEqDate.mockResolvedValue({ error: null });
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
        scheduled_generation_at: '2026-06-26T02:30:00.000Z',
        reveal_at: '2026-06-26T04:00:00.000Z',
        notification_at: '2026-06-26T11:00:00.000Z',
        tryon_input_fingerprint: expect.any(String),
        outfit_snapshot: expect.objectContaining({ name: outfit.name }),
      }),
      { onConflict: 'user_id,date' }
    );
    expect(mockSelect).toHaveBeenCalledWith('*');
    expect(mockSingle).toHaveBeenCalled();
  });

  it('omits the wear keys from the upsert by default', async () => {
    await plannedOutfitService.upsertApprovedOutfit({
      userId: 'user-1', dateKey: '2026-06-26', outfit, timezone: 'America/Toronto',
      widgetTryOnEnabled: false, now: new Date('2026-06-25T15:00:00.000Z'),
    });
    expect(mockUpsert.mock.calls[0][0]).not.toHaveProperty('worn_status');
    expect(mockUpsert.mock.calls[0][0]).not.toHaveProperty('worn_confirmed_at');
  });

  it('resets the wear answer when resetWear is set', async () => {
    await plannedOutfitService.upsertApprovedOutfit({
      userId: 'user-1', dateKey: '2026-06-26', outfit, timezone: 'America/Toronto',
      resetWear: true,
      widgetTryOnEnabled: false, now: new Date('2026-06-25T15:00:00.000Z'),
    });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ worn_status: null, worn_confirmed_at: null }),
      { onConflict: 'user_id,date' },
    );
  });

  it('retries the upsert without wear columns when they do not exist yet (resetWear)', async () => {
    mockSingle
      .mockResolvedValueOnce({ data: null, error: { message: "Could not find the 'worn_status' column of 'planned_outfits'" } })
      .mockResolvedValueOnce({ data: { id: 'planned-1' }, error: null });
    await plannedOutfitService.upsertApprovedOutfit({
      userId: 'user-1', dateKey: '2026-06-26', outfit, timezone: 'America/Toronto',
      resetWear: true,
      widgetTryOnEnabled: false, now: new Date('2026-06-25T15:00:00.000Z'),
    });
    expect(mockUpsert).toHaveBeenCalledTimes(2);
    expect(mockUpsert.mock.calls[1][0]).not.toHaveProperty('worn_status');
    expect(mockUpsert.mock.calls[1][0]).toHaveProperty('user_id', 'user-1');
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
      expect(mockFetchSelect).toHaveBeenCalledWith('date, outfit_snapshot, worn_status');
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

  describe('wear tracking', () => {
    beforeEach(() => {
      mockFetchSelect.mockReturnValue({ eq: mockFetchEq });
    });

    it('maps worn_status onto the outfit and drops unknown values', async () => {
      mockFetchEq.mockResolvedValue({
        data: [
          { date: '2026-06-28', outfit_snapshot: outfit, worn_status: 'worn' },
          { date: '2026-06-29', outfit_snapshot: outfit, worn_status: 'bogus' },
          { date: '2026-06-30', outfit_snapshot: outfit, worn_status: null },
        ],
        error: null,
      });
      const days = await plannedOutfitService.fetchPlannedOutfits('user-1');
      expect(days['2026-06-28'].outfit?.wornStatus).toBe('worn');
      expect(days['2026-06-29'].outfit?.wornStatus).toBeUndefined();
      expect(days['2026-06-30'].outfit?.wornStatus).toBeUndefined();
    });

    it('retries without worn_status when the column is missing', async () => {
      mockFetchEq
        .mockResolvedValueOnce({ data: null, error: { message: 'column planned_outfits.worn_status does not exist' } })
        .mockResolvedValueOnce({ data: [{ date: '2026-06-28', outfit_snapshot: outfit }], error: null });
      const days = await plannedOutfitService.fetchPlannedOutfits('user-1');
      expect(mockFetchSelect).toHaveBeenNthCalledWith(1, 'date, outfit_snapshot, worn_status');
      expect(mockFetchSelect).toHaveBeenNthCalledWith(2, 'date, outfit_snapshot');
      expect(days['2026-06-28'].outfit?.name).toBe('Rainy Smart');
      expect(days['2026-06-28'].outfit?.wornStatus).toBeUndefined();
    });

    it('setWornStatus updates status and confirmation time for the user and date', async () => {
      await plannedOutfitService.setWornStatus({ userId: 'user-1', dateKey: '2026-06-26', status: 'changed' });
      expect(mockUpdate).toHaveBeenCalledWith({
        worn_status: 'changed',
        worn_confirmed_at: expect.any(String),
      });
      expect(mockUpdateEqUser).toHaveBeenCalledWith('user_id', 'user-1');
      expect(mockUpdateEqDate).toHaveBeenCalledWith('date', '2026-06-26');
    });

    it('setWornStatus throws a clear error when the column is missing', async () => {
      mockUpdateEqDate.mockResolvedValue({ error: { message: "Could not find the 'worn_status' column of 'planned_outfits'" } });
      await expect(
        plannedOutfitService.setWornStatus({ userId: 'user-1', dateKey: '2026-06-26', status: 'worn' }),
      ).rejects.toThrow('Wear tracking is not available yet');
    });

    it('setWornStatus throws other Supabase errors', async () => {
      mockUpdateEqDate.mockResolvedValue({ error: { message: 'row denied' } });
      await expect(
        plannedOutfitService.setWornStatus({ userId: 'user-1', dateKey: '2026-06-26', status: 'worn' }),
      ).rejects.toThrow('row denied');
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

  it('requests a fresh try-on only after the user confirms regeneration', async () => {
    await plannedOutfitService.requestWidgetTryOnRegeneration({
      userId: 'user-1',
      dateKey: '2026-06-26',
    });

    expect(mockUpdate).toHaveBeenCalledWith({
      tryon_regeneration_requested_at: expect.any(String),
    });
    expect(mockUpdateEqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(mockUpdateEqDate).toHaveBeenCalledWith('date', '2026-06-26');
  });

  it('loads the current outfit version widget state for the planner action', async () => {
    mockFetchSelect
      .mockReturnValueOnce({ eq: mockStatePlannedEqUser })
      .mockReturnValueOnce({ eq: mockStateJobEqPlanned });
    mockStatePlannedEqUser.mockReturnValue({ eq: mockStatePlannedEqDate });
    mockStatePlannedEqDate.mockReturnValue({ maybeSingle: mockStatePlannedSingle });
    mockStatePlannedSingle.mockResolvedValue({
      data: { id: 'planned-1', outfit_version: 3 },
      error: null,
    });
    mockStateJobEqPlanned.mockReturnValue({ eq: mockStateJobEqVersion });
    mockStateJobEqVersion.mockReturnValue({ maybeSingle: mockStateJobSingle });
    mockStateJobSingle.mockResolvedValue({
      data: {
        status: 'needs_action',
        error_code: 'OUTFIT_CHANGED_AFTER_GENERATION',
        error_message: 'The outfit changed after generation.',
      },
      error: null,
    });

    await expect(plannedOutfitService.getWidgetTryOnState({
      userId: 'user-1',
      dateKey: '2026-06-26',
    })).resolves.toEqual({
      status: 'needs_action',
      errorCode: 'OUTFIT_CHANGED_AFTER_GENERATION',
      errorMessage: 'The outfit changed after generation.',
    });
  });

  describe('syncWidgetDailyLookSnapshot', () => {
    const mockPlannedMaybeSingle = jest.fn();
    const mockJobMaybeSingle = jest.fn();
    const mockResultMaybeSingle = jest.fn();
    const { setDailyFitWidgetSnapshot } = jest.requireMock('../widgetBridge');

    beforeEach(() => {
      mockFrom.mockImplementation(((table: string) => {
        if (table === 'planned_outfits') {
          return {
            select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mockPlannedMaybeSingle }) }) }),
          };
        }
        if (table === 'widget_tryon_jobs') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({ limit: () => ({ maybeSingle: mockJobMaybeSingle }) }),
                }),
              }),
            }),
          };
        }
        if (table === 'virtual_tryon_results') {
          return {
            select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mockResultMaybeSingle }) }) }),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }) as never);
    });

    it('pushes a ready snapshot with the widget-sized try-on image once the job completes', async () => {
      mockPlannedMaybeSingle.mockResolvedValue({
        data: {
          id: 'planned-1',
          date: '2026-07-10',
          outfit_snapshot: outfit,
          outfit_version: 1,
          widget_tryon_enabled: true,
          scheduled_generation_at: '2026-07-10T07:25:04.524Z',
          reveal_at: '2026-07-10T04:00:00.000Z',
        },
        error: null,
      });
      mockJobMaybeSingle.mockResolvedValue({
        data: { status: 'ready', tryon_result_id: 'tryon-1' },
        error: null,
      });
      mockResultMaybeSingle.mockResolvedValue({
        data: {
          result_image_url:
            'https://proj.supabase.co/storage/v1/object/public/tryon-results/hero.png',
          processing_status: 'completed',
        },
        error: null,
      });

      await plannedOutfitService.syncWidgetDailyLookSnapshot({
        userId: 'user-1',
        dateKey: '2026-07-10',
      });

      expect(setDailyFitWidgetSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-07-10',
          status: 'ready',
          tryonResultId: 'tryon-1',
          resultImageUrl:
            'https://proj.supabase.co/storage/v1/render/image/public/tryon-results/hero.png?width=640&height=960&resize=contain&quality=80',
        })
      );
    });

    it('pushes needs_action when there is no job and widget try-on is disabled', async () => {
      mockPlannedMaybeSingle.mockResolvedValue({
        data: {
          id: 'planned-1',
          date: '2026-07-10',
          outfit_snapshot: outfit,
          outfit_version: 1,
          widget_tryon_enabled: false,
          scheduled_generation_at: null,
          reveal_at: null,
        },
        error: null,
      });
      mockJobMaybeSingle.mockResolvedValue({ data: null, error: null });

      await plannedOutfitService.syncWidgetDailyLookSnapshot({
        userId: 'user-1',
        dateKey: '2026-07-10',
      });

      expect(setDailyFitWidgetSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'needs_action', resultImageUrl: null })
      );
    });

    it('pushes no_plan when no outfit is planned for the day', async () => {
      mockPlannedMaybeSingle.mockResolvedValue({ data: null, error: null });

      await plannedOutfitService.syncWidgetDailyLookSnapshot({
        userId: 'user-1',
        dateKey: '2026-07-10',
      });

      expect(setDailyFitWidgetSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'no_plan', outfit: null })
      );
    });

    it('keeps the previous snapshot when the plan query fails', async () => {
      mockPlannedMaybeSingle.mockResolvedValue({
        data: null,
        error: { message: 'network down' },
      });

      await plannedOutfitService.syncWidgetDailyLookSnapshot({
        userId: 'user-1',
        dateKey: '2026-07-10',
      });

      expect(setDailyFitWidgetSnapshot).not.toHaveBeenCalled();
    });
  });
});
