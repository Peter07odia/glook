import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockMaybeSingle = jest.fn();
const mockEnableForUser = jest.fn();
jest.mock('../../lib/supabase', () => {
  const chain: any = {};
  ['from', 'select', 'eq', 'lte', 'gt'].forEach(k => { chain[k] = () => chain; });
  chain.maybeSingle = () => mockMaybeSingle();
  return { supabase: chain };
});
jest.mock('../widgetAutomationService', () => {
  const storage = require('@react-native-async-storage/async-storage');
  const store = storage.default ?? storage;
  return {
    widgetAutomationService: {
      getWidgetTryOnEnabledDefault: async () => (await store.getItem('daily-fit-tryon-default')) !== 'off',
      setWidgetTryOnDefault: (on: boolean) => store.setItem('daily-fit-tryon-default', on ? 'on' : 'off'),
      isAutomationEnabled: async () => false,
      enableForUser: (...args: unknown[]) => mockEnableForUser(...args),
    },
  };
});

import { buildDailyFitIntroMessage, confirmDailyFitDefault, resolveWidgetTryOnForSave } from '../dailyFitIntro';

const completeLook = {
  name: 'Thursday',
  items: [
    { id: 't', name: 'Tee', category: 'tops', source: 'wardrobe', wardrobeItemId: 't', image: 't.png' },
    { id: 'b', name: 'Jeans', category: 'bottoms', source: 'wardrobe', wardrobeItemId: 'b', image: 'b.png' },
    { id: 's', name: 'Boots', category: 'footwear', source: 'wardrobe', wardrobeItemId: 's', image: 's.png' },
  ],
} as any;

function answerIntro(button: 'Keep on' | 'Turn off') {
  return jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    setTimeout(() => buttons?.find(b => b.text === button)?.onPress?.(), 0);
  });
}

describe('Daily Fit default and explainer', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
    mockEnableForUser.mockReset().mockResolvedValue({});
    mockMaybeSingle.mockResolvedValue({ data: { tryon_credits_total: 5, tryon_credits_used: 2 } });
    (Platform as any).OS = 'ios';
  });

  it('states the per-day credit cost and the remaining balance', () => {
    expect(buildDailyFitIntroMessage(3)).toContain('Each planned day uses 1 try-on credit. You have 3 try-on credits left this month.');
    expect(buildDailyFitIntroMessage(null)).not.toContain('left this month');
  });

  it('turns widget try-on on by default and asks only once for a whole week of saves', async () => {
    const alert = answerIntro('Keep on');
    const results = await Promise.all(Array.from({ length: 7 }, () => confirmDailyFitDefault('user-1')));
    expect(results).toEqual(Array(7).fill(true));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toContain('You have 3 try-on credits left this month.');
    expect(mockEnableForUser).toHaveBeenCalledWith('user-1');
    expect(await confirmDailyFitDefault('user-1')).toBe(true);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it('keeps new days off after the user chooses Turn off', async () => {
    const alert = answerIntro('Turn off');
    expect(await resolveWidgetTryOnForSave(completeLook, 'user-1')).toBe(false);
    expect(await resolveWidgetTryOnForSave(completeLook, 'user-1')).toBe(false);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(mockEnableForUser).not.toHaveBeenCalled();
  });

  it('respects a per-day choice and never enables an incomplete look', async () => {
    const alert = answerIntro('Keep on');
    expect(await resolveWidgetTryOnForSave({ ...completeLook, widgetTryOnEnabled: false }, 'user-1')).toBe(false);
    expect(alert).not.toHaveBeenCalled();
    expect(await resolveWidgetTryOnForSave({ ...completeLook, items: completeLook.items.slice(0, 1) }, 'user-1')).toBe(false);
    expect(await resolveWidgetTryOnForSave(completeLook, 'user-1')).toBe(true);
  });
});
