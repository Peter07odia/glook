import fs from 'fs';
import path from 'path';
import {
  getTryOnLoadingPercentage, getTryOnLoadingPresentation, preloadTryOnImage, updateTryOnLoadingPhase, waitForTryOnLoadingResult,
  type TryOnLoadingSession,
} from '../tryOnLoadingModel';

const initial: TryOnLoadingSession = {
  id: 1, startedAt: 0, phaseStartedAt: 0, phase: 'preparing',
  items: [{ imageUrl: 'https://example.com/jacket.jpg', name: 'Leather jacket', label: 'leather jacket' }],
};

describe('try-on loading progress and copy', () => {
  it('moves monotonically through preparation, creation, saving and real completion', () => {
    let session = initial;
    let progress = 0;
    for (let now = 0; now <= 32000; now += 100) {
      if (now === 3000) session = updateTryOnLoadingPhase(session, 'creating', now);
      if (now === 30000) session = updateTryOnLoadingPhase(session, 'saving', now);
      const value = getTryOnLoadingPresentation(session, now, progress);
      expect(value.progress).toBeGreaterThanOrEqual(progress);
      expect(value.progress).toBeLessThan(1);
      progress = value.progress;
    }
    expect(getTryOnLoadingPresentation(updateTryOnLoadingPhase(session, 'done', 32001), 32001, progress).progress).toBe(1);
  });

  it('reaches about 90% near 30 seconds, then keeps creeping without completing', () => {
    const session = updateTryOnLoadingPhase(initial, 'creating', 3000);
    expect(getTryOnLoadingPresentation(session, 30000).progress).toBeCloseTo(0.9);
    const values = [31000, 45000, 90000, 150000, 300000].map(now => getTryOnLoadingPresentation(session, now).progress);
    expect(values.every((value, i) => value < 0.97 && (!i || value > values[i - 1]))).toBe(true);
  });

  it('uses calm slow/background states with a pending percentage and no ETA', () => {
    const session = updateTryOnLoadingPhase(initial, 'creating', 3000);
    expect(getTryOnLoadingPresentation(session, 44999).state).toBe('creating');
    expect(getTryOnLoadingPresentation(session, 45000)).toMatchObject({ state: 'slow' });
    expect(getTryOnLoadingPresentation(session, 150000)).toMatchObject({ state: 'background' });
    expect(getTryOnLoadingPresentation(session, 45000)).not.toHaveProperty('timeLeft');
    expect(getTryOnLoadingPresentation(session, 300000).progress).toBeLessThan(1);
  });

  it('builds the visible percentage around the unchanged message timing', () => {
    const creating = updateTryOnLoadingPhase(initial, 'creating', 3000);
    const start = getTryOnLoadingPresentation(initial, 0);
    expect(getTryOnLoadingPercentage(start.progress, start.state)).toBe(0);
    const finalDetails = getTryOnLoadingPresentation(creating, 25000);
    expect(finalDetails.message).toBe('Adding the final details…');
    expect(getTryOnLoadingPercentage(finalDetails.progress, finalDetails.state)).toBeGreaterThanOrEqual(80);
    expect(getTryOnLoadingPercentage(getTryOnLoadingPresentation(creating, 30000).progress, 'creating')).toBe(90);
    for (const progress of [0.97, 0.99999, 1]) expect(getTryOnLoadingPercentage(progress, 'creating')).toBeLessThan(100);
    expect(getTryOnLoadingPercentage(1, 'done')).toBe(100);
  });

  it('spreads the estimate across the wait and keeps each item-specific phrase on its matching photo', () => {
    const dress = { name: 'Midi dress', label: 'midi dress', imageUrl: 'dress.jpg' };
    const shoes = { name: 'Slingback pumps', label: 'slingback pumps', imageUrl: 'shoes.jpg' };
    const bag = { name: 'Shoulder bag', label: 'shoulder bag', imageUrl: 'bag.jpg' };
    const session = updateTryOnLoadingPhase({ ...initial, items: [dress, shoes, bag] }, 'creating', 1000);
    expect(getTryOnLoadingPresentation(session, 2000)).toMatchObject({ message: 'Fitting your midi dress…', activeItem: dress });
    expect(getTryOnLoadingPresentation(session, 5000)).toMatchObject({ message: 'Matching your slingback pumps…', activeItem: shoes });
    expect(getTryOnLoadingPresentation(session, 10000).activeItem).toBe(bag);
    const at14 = getTryOnLoadingPresentation(session, 14000).progress;
    expect(at14).toBeLessThan(0.65);
    const nearFinish = [24000, 27000, 30000, 33000].map(now => getTryOnLoadingPercentage(getTryOnLoadingPresentation(session, now).progress, 'creating'));
    expect(new Set(nearFinish).size).toBe(4);
  });

  it('keeps copy state-specific, short, and safe for long product names', () => {
    const session = { ...updateTryOnLoadingPhase(initial, 'creating', 3000), items: [
      { imageUrl: '', name: 'An extremely long product title with many brand names and construction details' },
    ] };
    for (let now = 3000; now <= 200000; now += 5000) {
      const value = getTryOnLoadingPresentation(session, now);
      expect(value.message.length).toBeLessThanOrEqual(40);
      expect(value.message).not.toContain('undefined');
      if (value.state === 'slow' || value.state === 'background') expect(value.message).not.toContain('final details');
    }
    expect(getTryOnLoadingPresentation(initial, 1000).message).toBe('Getting your outfit ready…');
  });

  it('never lowers progress on a failure after saving', () => {
    const failed = updateTryOnLoadingPhase(initial, 'failed', 35000);
    expect(getTryOnLoadingPresentation(failed, 35000, 0.986).progress).toBe(0.986);
  });

  it('keeps repeated phase events from resetting the phase clock', () => {
    const creating = updateTryOnLoadingPhase(initial, 'creating', 3000);
    expect(updateTryOnLoadingPhase(creating, 'creating', 10000)).toBe(creating);
  });

  it.each(['color', 'pose', 'location', 'video'] as const)('starts %s at zero and uses action-specific messages', kind => {
    const session = { ...initial, kind, phase: 'creating' as const };
    const start = getTryOnLoadingPresentation(session, 0);
    expect(getTryOnLoadingPercentage(start.progress, start.state)).toBe(0);
    expect(start.message).toMatch(kind === 'color' ? /Updating/ : kind === 'pose' ? /pose/ : kind === 'location' ? /location/ : /life/);
    for (let time = 0; time <= 360000; time += 5000) {
      const value = getTryOnLoadingPresentation(session, time);
      expect(value.message.length).toBeLessThanOrEqual(40);
      expect(getTryOnLoadingPercentage(value.progress, value.state)).toBeLessThan(100);
    }
  });

  it('uses a longer video estimate and waits for a real readiness event to reach 100', () => {
    const session = { ...initial, kind: 'video' as const, phase: 'creating' as const };
    const at30 = getTryOnLoadingPresentation(session, 30000);
    expect(at30.progress).toBeLessThan(0.5);
    expect(getTryOnLoadingPresentation(session, 60000).state).toBe('creating');
    expect(getTryOnLoadingPresentation(session, 150000).state).toBe('slow');
    expect(getTryOnLoadingPresentation(session, 300000).state).toBe('background');
    const done = getTryOnLoadingPresentation(updateTryOnLoadingPhase(session, 'done', 120000), 120000);
    expect(done).toMatchObject({ progress: 1, message: 'Your video is ready.' });
  });
});

describe('same-job observation and result preload', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('continues the same job after an unfinished polling window', async () => {
    const ready = { processing_status: 'completed', result_image_url: 'https://example.com/result.jpg' };
    const poll = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(ready);
    expect(await waitForTryOnLoadingResult(poll, () => true)).toBe(ready);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it('returns real backend failures immediately and bounds prolonged observation', async () => {
    const failure = { processing_status: 'failed' };
    expect(await waitForTryOnLoadingResult(async () => failure, () => true)).toBe(failure);
    const poll = jest.fn().mockResolvedValue(null);
    expect(await waitForTryOnLoadingResult(poll, () => true)).toBeNull();
    expect(poll).toHaveBeenCalledTimes(5);
  });

  it('ignores an old observation after the user has moved to a new request', async () => {
    let current = true;
    const poll = jest.fn(async () => { current = false; return { result_image_url: 'old.jpg' }; });
    expect(await waitForTryOnLoadingResult(poll, () => current)).toBeNull();
    expect(poll).toHaveBeenCalledTimes(1);
  });

  it('accepts completion only when the image preload actually succeeds', async () => {
    await expect(preloadTryOnImage(async () => true)).resolves.toBeUndefined();
    await expect(preloadTryOnImage(async () => false)).rejects.toThrow('could not be loaded');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('releases a stuck image download without leaving a timer behind', async () => {
    const waiting = preloadTryOnImage(() => new Promise(() => {}));
    const assertion = expect(waiting).rejects.toThrow('timed out');
    await jest.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('Lottie delivery contract', () => {
  const filename = path.join(__dirname, '../../../../assets/animations/tryon-loading.json');
  const animation = JSON.parse(fs.readFileSync(filename, 'utf8'));

  it('is under 200 KB, vector-only, and provides all named segments at 30fps', () => {
    expect(fs.statSync(filename).size).toBeLessThan(200000);
    expect(animation.fr).toBe(30);
    expect(animation.markers.map((marker: any) => marker.cm)).toEqual(['intro', 'loop', 'loop_slow', 'finish']);
    expect(animation.markers[3].dr / animation.fr).toBeLessThan(0.8);
    expect(animation.layers.some((layer: any) => layer.ty === 5)).toBe(false);
    expect(animation.assets.some((asset: any) => asset.p)).toBe(false);
  });

  it('has identical endpoints for both seamless loops', () => {
    for (const asset of animation.assets) {
      for (const property of ['s', 'o', 'p']) {
        const keyframes = asset.layers[0].ks[property].k;
        expect(keyframes.find((key: any) => key.t === 30).s).toEqual(keyframes.find((key: any) => key.t === 150).s);
        expect(keyframes.find((key: any) => key.t === 150).s).toEqual(keyframes.find((key: any) => key.t === 330).s);
      }
    }
  });

  it('keeps the dots fine and gives them horizontal drift as they pulse', () => {
    for (const asset of animation.assets) {
      const dot = asset.layers[0];
      const diameter = dot.shapes[0].s.k[0];
      const peakScale = Math.max(...dot.ks.s.k.map((key: any) => key.s[0])) / 100;
      expect(diameter * peakScale).toBeLessThan(4);
      expect(new Set(dot.ks.p.k.map((key: any) => key.s[0])).size).toBeGreaterThan(4);
    }
  });
});
