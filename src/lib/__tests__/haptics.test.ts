import * as Haptics from 'expo-haptics';
import { haptics } from '../haptics';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));

describe('haptics', () => {
  beforeEach(() => jest.clearAllMocks());

  it('maps each feedback to the right expo-haptics call', () => {
    haptics.tap();
    haptics.tick();
    haptics.success();
    haptics.warning();
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
  });

  it('never throws when the haptic engine fails', async () => {
    (Haptics.impactAsync as jest.Mock).mockImplementationOnce(() => Promise.reject(new Error('no engine')));
    (Haptics.selectionAsync as jest.Mock).mockImplementationOnce(() => { throw new Error('no module'); });
    expect(() => haptics.tap()).not.toThrow();
    expect(() => haptics.tick()).not.toThrow();
    await Promise.resolve();
  });
});
