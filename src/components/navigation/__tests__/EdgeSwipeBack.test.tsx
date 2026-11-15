import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

// Records the Pan gesture's callbacks so the test can drive a swipe.
const mockPan: { handlers: Record<string, (...args: any[]) => void>; enabled: boolean[] } = {
  handlers: {},
  enabled: [],
};

jest.mock('react-native-gesture-handler', () => {
  const makeBuilder = (): any => {
    const builder: any = new Proxy({}, {
      get: (_target, prop: string) => (...args: any[]) => {
        if (prop.startsWith('on')) mockPan.handlers[prop] = args[0];
        if (prop === 'enabled') mockPan.enabled.push(args[0]);
        return builder;
      },
    });
    return builder;
  };
  const { View } = require('react-native');
  return {
    GestureHandlerRootView: View,
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: { Pan: makeBuilder },
  };
});

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    Extrapolation: { CLAMP: 'clamp' },
    interpolate: () => 0,
    useSharedValue: (initial: unknown) => {
      const ReactModule = require('react');
      return ReactModule.useRef({ value: initial }).current;
    },
    useAnimatedStyle: () => ({}),
    withSpring: (value: unknown) => value,
    withTiming: (value: unknown, _config: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return value;
    },
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
  };
});

import EdgeSwipeBack from '../EdgeSwipeBack';

const WIDTH = 390; // useWindowDimensions is stubbed to this width below

const swipe = ({ startX, dx, vx = 0 }: { startX: number; dx: number; vx?: number }) => {
  act(() => {
    mockPan.handlers.onBegin({ absoluteX: startX });
    mockPan.handlers.onUpdate({ translationX: dx });
    mockPan.handlers.onEnd({ translationX: dx, velocityX: vx }, true);
  });
};

describe('EdgeSwipeBack', () => {
  let renderer: ReactTestRenderer | null = null;

  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const RN = require('react-native');
    jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: WIDTH, height: 844, scale: 3, fontScale: 1 });
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockPan.handlers = {};
    mockPan.enabled = [];
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    renderer = null;
    jest.useRealTimers();
  });

  const render = (element: React.ReactElement) => {
    act(() => {
      renderer = create(element);
    });
  };

  it('goes back on a long swipe from the left edge', () => {
    const onBack = jest.fn();
    render(<EdgeSwipeBack onBack={onBack}><Text>Sheet</Text></EdgeSwipeBack>);

    swipe({ startX: 4, dx: WIDTH * 0.5 });

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('calls onBack only through the guard when one is provided', () => {
    const onBack = jest.fn();
    const guard = jest.fn();
    render(<EdgeSwipeBack onBack={onBack} guard={guard}><Text>Sheet</Text></EdgeSwipeBack>);

    swipe({ startX: 4, dx: WIDTH * 0.5 });

    expect(guard).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();

    // The guard's "Discard" is what goes back.
    act(() => guard.mock.calls[0][0]());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('does not go back when the guard keeps editing', () => {
    const onBack = jest.fn();
    const guard = jest.fn(); // never calls proceed
    render(<EdgeSwipeBack onBack={onBack} guard={guard}><Text>Sheet</Text></EdgeSwipeBack>);

    swipe({ startX: 4, dx: WIDTH * 0.6 });
    act(() => { jest.runAllTimers(); });

    expect(onBack).not.toHaveBeenCalled();
  });

  it('ignores swipes that start away from the edge or stop short', () => {
    const onBack = jest.fn();
    const guard = jest.fn();
    render(<EdgeSwipeBack onBack={onBack} guard={guard}><Text>Sheet</Text></EdgeSwipeBack>);

    swipe({ startX: 120, dx: WIDTH * 0.6 });
    swipe({ startX: 4, dx: WIDTH * 0.2 });

    expect(guard).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('calls onThresholdCross once as the drag moves past the go-back distance', () => {
    const onThresholdCross = jest.fn();
    render(
      <EdgeSwipeBack onBack={jest.fn()} onThresholdCross={onThresholdCross}>
        <Text>Sheet</Text>
      </EdgeSwipeBack>,
    );

    act(() => {
      mockPan.handlers.onBegin({ absoluteX: 4 });
      mockPan.handlers.onUpdate({ translationX: WIDTH * 0.2 });
      mockPan.handlers.onUpdate({ translationX: WIDTH * 0.4 });
      mockPan.handlers.onUpdate({ translationX: WIDTH * 0.5 });
    });

    expect(onThresholdCross).toHaveBeenCalledTimes(1);
  });

  it('passes enabled through to the gesture', () => {
    render(<EdgeSwipeBack onBack={jest.fn()} enabled={false}><Text>Sheet</Text></EdgeSwipeBack>);
    expect(mockPan.enabled[mockPan.enabled.length - 1]).toBe(false);
  });
});
