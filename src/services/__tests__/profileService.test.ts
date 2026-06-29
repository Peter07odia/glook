jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
  },
}));

import { supabase } from '../../lib/supabase';
import { upsertProfile } from '../profileService';

const existingProfile = {
  id: 'user-1',
  email: 'old@example.com',
  full_name: null,
  username: null,
  avatar_url: null,
  date_of_birth: null,
  gender: 'female',
  phone_number: null,
  style_preferences: { styles: ['minimal'] },
  favorite_colors: [],
  clothing_sizes: {},
  preferred_brands: [],
  body_measurements: {},
  notification_preferences: {},
  privacy_settings: {},
  onboarding_completed: false,
  is_premium: false,
  subscription_tier: 'free',
  signup_at: '2026-01-01T00:00:00.000Z',
  intro_period_expires_at: null,
  current_plan_started_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('profileService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('updates an existing profile without using upsert-only insert privileges', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: existingProfile, error: null });
    const single = jest.fn().mockResolvedValue({
      data: { ...existingProfile, gender: 'male' },
      error: null,
    });
    const updateSelect = jest.fn().mockReturnValue({ single });
    const updateEq = jest.fn().mockReturnValue({ select: updateSelect });
    const update = jest.fn().mockReturnValue({ eq: updateEq });
    const upsert = jest.fn();
    const insert = jest.fn();
    const fetchEq = jest.fn().mockReturnValue({ maybeSingle });
    const fetchSelect = jest.fn().mockReturnValue({ eq: fetchEq });

    (supabase.from as jest.Mock)
      .mockReturnValueOnce({ select: fetchSelect })
      .mockReturnValueOnce({ update, upsert, insert });

    const profile = await upsertProfile('user-1', 'new@example.com', {
      gender: 'male',
      stylePreferences: { budgetRange: '$100-$250' },
    });

    expect(profile?.gender).toBe('male');
    expect(update).toHaveBeenCalledWith(expect.not.objectContaining({ id: 'user-1' }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      email: 'new@example.com',
      gender: 'male',
      style_preferences: expect.objectContaining({
        styles: ['minimal'],
        budgetRange: '$100-$250',
      }),
    }));
    expect(updateEq).toHaveBeenCalledWith('id', 'user-1');
    expect(upsert).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
});
