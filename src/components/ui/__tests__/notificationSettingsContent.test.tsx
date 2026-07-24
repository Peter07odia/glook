import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const mockGetPreferences = jest.fn();
const mockSetPreference = jest.fn();

jest.mock('../../../services/notificationPreferencesService', () => ({
  notificationPreferencesService: {
    getPreferences: mockGetPreferences,
    setPreference: mockSetPreference,
  },
}));

describe('NotificationSettingsContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPreferences.mockResolvedValue({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: true,
    });
    mockSetPreference.mockResolvedValue({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: false,
    });
  });

  it('loads notification preferences and saves a changed toggle', async () => {
    const { NotificationSettingsContent } = require('../NotificationSettingsContent');
    let renderer!: ReactTestRenderer;

    await act(async () => {
      renderer = create(<NotificationSettingsContent userId="user-1" />);
    });

    const videoReadyText = renderer.root.findAll(
      (node) => node.children.includes('Video ready'),
    );
    expect(videoReadyText.length).toBeGreaterThan(0);

    await act(async () => {
      renderer.root
        .findByProps({ accessibilityLabel: 'Video ready notifications' })
        .props.onValueChange(false);
    });

    expect(mockSetPreference).toHaveBeenCalledWith('user-1', 'videoCompleted', false);
  });
});
