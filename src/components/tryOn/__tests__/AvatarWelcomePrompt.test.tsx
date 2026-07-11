import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  AvatarWelcomePrompt,
  shouldShowAvatarWelcome,
} from '../AvatarWelcomePrompt';

describe('shouldShowAvatarWelcome', () => {
  const eligible = {
    isAuthenticated: true,
    avatarsLoaded: true,
    avatarCount: 0,
    hasSeenPrompt: false,
  };

  it('shows for an authenticated first-time user with no avatars', () => {
    expect(shouldShowAvatarWelcome(eligible)).toBe(true);
  });

  it('never shows before avatars have loaded (avoids flashing at startup)', () => {
    expect(shouldShowAvatarWelcome({ ...eligible, avatarsLoaded: false })).toBe(false);
  });

  it('never shows for unauthenticated users', () => {
    expect(shouldShowAvatarWelcome({ ...eligible, isAuthenticated: false })).toBe(false);
  });

  it('never shows once the user has a personal avatar', () => {
    expect(shouldShowAvatarWelcome({ ...eligible, avatarCount: 1 })).toBe(false);
  });

  it('never shows again after the user dismissed it once', () => {
    expect(shouldShowAvatarWelcome({ ...eligible, hasSeenPrompt: true })).toBe(false);
  });
});

describe('AvatarWelcomePrompt', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });

  function render(props: Partial<React.ComponentProps<typeof AvatarWelcomePrompt>> = {}) {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <AvatarWelcomePrompt
          visible
          onGetStarted={jest.fn()}
          onDismiss={jest.fn()}
          {...props}
        />
      );
    });
    return renderer;
  }

  it('offers Get Started and Later actions when visible', () => {
    const renderer = render();
    const labels = renderer.root
      .findAll(node => typeof node.props.accessibilityLabel === 'string')
      .map(node => node.props.accessibilityLabel);

    expect(labels).toEqual(
      expect.arrayContaining(['Get started creating your avatar', 'Maybe later'])
    );
  });

  it('fires onGetStarted when Get Started is pressed', () => {
    const onGetStarted = jest.fn();
    const renderer = render({ onGetStarted });

    act(() => {
      renderer.root
        .find(node => node.props.accessibilityLabel === 'Get started creating your avatar')
        .props.onPress();
    });

    expect(onGetStarted).toHaveBeenCalledTimes(1);
  });

  it('fires onDismiss for Later and for the hardware back gesture', () => {
    const onDismiss = jest.fn();
    const renderer = render({ onDismiss });

    act(() => {
      renderer.root
        .find(node => node.props.accessibilityLabel === 'Maybe later')
        .props.onPress();
    });
    act(() => {
      renderer.root.findByProps({ testID: 'avatar-welcome-modal' }).props.onRequestClose();
    });

    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('renders nothing when not visible', () => {
    const renderer = render({ visible: false });
    expect(
      renderer.root.findByProps({ testID: 'avatar-welcome-modal' }).props.visible
    ).toBe(false);
  });
});
