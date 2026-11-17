const mockSelect = jest.fn();
const mockUpdate = jest.fn();

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => {
      if (table !== 'profiles') {
        throw new Error(`Unexpected table ${table}`);
      }

      return {
        select: mockSelect,
        update: mockUpdate,
      };
    }),
  },
}));

describe('notificationPreferencesService', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('returns defaults when the profile has no stored preferences', async () => {
    const eq = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
      data: { notification_preferences: {} },
      error: null,
    });
    mockSelect.mockReturnValue({ eq, single });

    const { notificationPreferencesService } = require('../notificationPreferencesService');

    await expect(notificationPreferencesService.getPreferences('user-1')).resolves.toEqual({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: true,
      priceDrops: true,
    });

    expect(mockSelect).toHaveBeenCalledWith('notification_preferences');
    expect(eq).toHaveBeenCalledWith('id', 'user-1');
    expect(single).toHaveBeenCalled();
  });

  it('persists a single preference while preserving existing values', async () => {
    const selectEq = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
      data: {
        notification_preferences: {
          dailyLookReady: false,
          tryOnNeedsAction: true,
        },
      },
      error: null,
    });
    mockSelect.mockReturnValue({ eq: selectEq, single });

    const updateEq = jest.fn().mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: updateEq });

    const { notificationPreferencesService } = require('../notificationPreferencesService');

    await expect(
      notificationPreferencesService.setPreference('user-1', 'videoCompleted', false),
    ).resolves.toEqual({
      dailyLookReady: false,
      tryOnNeedsAction: true,
      videoCompleted: false,
      priceDrops: true,
    });

    expect(mockUpdate).toHaveBeenCalledWith({
      notification_preferences: {
        dailyLookReady: false,
        tryOnNeedsAction: true,
        videoCompleted: false,
        priceDrops: true,
      },
      updated_at: expect.any(String),
    });
    expect(updateEq).toHaveBeenCalledWith('id', 'user-1');
  });
});
