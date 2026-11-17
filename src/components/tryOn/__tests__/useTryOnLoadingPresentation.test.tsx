import React from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useTryOnLoadingPresentation } from '../useTryOnLoadingPresentation';
import { type TryOnLoadingSession } from '../tryOnLoadingModel';

describe('try-on loading controller lifecycle', () => {
  let tree: ReactTestRenderer;
  let motionChange: (value: boolean) => void;
  let appChange: (value: string) => void;
  const remove = jest.fn();
  let latest: ReturnType<typeof useTryOnLoadingPresentation>;
  const session: TryOnLoadingSession = {
    id: 1, startedAt: 0, phaseStartedAt: 3000, creatingStartedAt: 3000, phase: 'creating', items: [],
  };
  function Probe({ visible = true, value = session }: { visible?: boolean; value?: TryOnLoadingSession }) {
    latest = useTryOnLoadingPresentation(value, visible);
    return null;
  }
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(3000);
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback: any) => { appChange = callback; return { remove: jest.fn() }; });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((...args: unknown[]) => {
      motionChange = args[1] as (value: boolean) => void;
      return { remove } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>;
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    jest.restoreAllMocks();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('keeps elapsed progress when minimized and resumes without going backwards', async () => {
    await act(async () => { tree = create(<Probe />); });
    act(() => jest.advanceTimersByTime(10000));
    const before = latest.progress;
    act(() => tree.update(<Probe visible={false} />));
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(40000));
    act(() => tree.update(<Probe />));
    expect(latest.progress).toBeGreaterThan(before);
    expect(latest.state).toBe('slow');
    expect(latest).not.toHaveProperty('timeLeft');
  });

  it('responds to system reduced motion and removes timers and listeners on unmount', async () => {
    await act(async () => { tree = create(<Probe />); });
    expect(latest.reduceMotion).toBe(false);
    act(() => motionChange(true));
    expect(latest.reduceMotion).toBe(true);
    act(() => tree.unmount());
    jest.runAllTicks(); // React's async act schedules a microtask; it is not a loading timer.
    expect(remove).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('pauses its estimate clock in the background and resumes against elapsed job time', async () => {
    await act(async () => { tree = create(<Probe />); });
    act(() => jest.advanceTimersByTime(10000));
    const before = latest.progress;
    act(() => appChange('background'));
    expect(latest.appActive).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(30000));
    act(() => appChange('active'));
    expect(latest.appActive).toBe(true);
    expect(latest.progress).toBeGreaterThan(before);
  });

  it('stops its clock on completion and resets progress for a new request', async () => {
    await act(async () => { tree = create(<Probe />); });
    act(() => tree.update(<Probe value={{ ...session, phase: 'done', phaseStartedAt: Date.now() }} />));
    jest.runAllTicks();
    expect(latest.progress).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
    const newSession = { ...session, id: 2, phase: 'preparing' as const, startedAt: Date.now(), phaseStartedAt: Date.now() };
    act(() => tree.update(<Probe value={newSession} />));
    expect(latest.progress).toBe(0);
    expect(latest.state).toBe('preparing');
  });
});
