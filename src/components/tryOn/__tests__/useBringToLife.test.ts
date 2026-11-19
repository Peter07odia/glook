import React, { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert } from 'react-native';
import {
  canApplyCanvasVideoRefresh,
  runBringToLife,
  shouldReleaseAutoResume,
  useBringToLife,
  type UseBringToLifeArgs,
} from '../useBringToLife';
import { virtualTryOnService } from '../../../services/virtualTryOnService';

jest.mock('../../../services/virtualTryOnService', () => ({
  virtualTryOnService: {
    generateVideoForResult: jest.fn(),
    pollVideoGeneration: jest.fn(),
  },
}));

const mockGenerate = virtualTryOnService.generateVideoForResult as jest.Mock;
const mockPoll = virtualTryOnService.pollVideoGeneration as jest.Mock;

interface ResumeHarnessProps extends UseBringToLifeArgs {
  resultId: string;
  onHook: (value: ReturnType<typeof useBringToLife>) => void;
  onSignal: (resultId: string, signal: AbortSignal) => void;
}

function ResumeHarness({ resultId, onHook, onSignal, ...callbacks }: ResumeHarnessProps) {
  const hook = useBringToLife(callbacks);
  onHook(hook);

  useEffect(() => {
    const controller = new AbortController();
    onSignal(resultId, controller.signal);
    void hook.bringToLife({
      resultId,
      imageUrl: null,
      resumeOnly: true,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [resultId, hook.bringToLife, onSignal]);

  return null;
}

function CancelHarness({ onHook }: { onHook: (value: ReturnType<typeof useBringToLife>) => void }) {
  const hook = useBringToLife();
  onHook(hook);

  useEffect(() => {
    void hook.bringToLife({
      resultId: 'r1',
      imageUrl: null,
      resumeOnly: true,
    });
  }, [hook.bringToLife]);

  return null;
}

describe('runBringToLife', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('aborts before any network call when imageUrl is missing', async () => {
    await runBringToLife({ resultId: 'r1', imageUrl: null });
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Image Unavailable', expect.any(String));
  });

  it('generates then polls and fires success callbacks', async () => {
    mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });
    const onVideoGenerated = jest.fn();
    const onAfterSuccess = jest.fn();

    const outcome = await runBringToLife(
      { resultId: 'r1', imageUrl: 'https://i/img.png' },
      { onVideoGenerated, onAfterSuccess },
    );

    expect(outcome).toBe('completed');
    expect(mockGenerate).toHaveBeenCalledWith('r1', expect.objectContaining({ imageUrl: 'https://i/img.png' }));
    expect(mockPoll).toHaveBeenCalledWith('r1', {});
    expect(onVideoGenerated).toHaveBeenCalled();
    // onAfterSuccess fires via the success Alert's button onPress:
    const successCall = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Success!');
    (successCall![2] as Array<{ onPress?: () => void }>)[0].onPress?.();
    expect(onAfterSuccess).toHaveBeenCalled();
  });

  it('completes inline without blocking autoplay with a success alert', async () => {
    mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });
    const onVideoGenerated = jest.fn();

    await expect(runBringToLife(
      { resultId: 'r1', imageUrl: 'https://i/img.png' },
      { onVideoGenerated, showSuccessAlert: false },
    )).resolves.toBe('completed');

    expect(onVideoGenerated).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalledWith('Success!', expect.anything(), expect.anything());
  });

  it('passes accepted-operation recovery data from start into polling', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      message: 'ok',
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
      operationPersisted: false,
    });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });

    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });

    expect(mockPoll).toHaveBeenCalledWith('r1', {
      recovery: {
        operationName: 'operations/veo-123',
        recoveryToken: 'signed-token',
        operationPersisted: false,
      },
    });
  });

  it('does not send recovery polling fields for a normally persisted operation', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      message: 'ok',
      operationName: 'operations/veo-123',
      operationPersisted: true,
    });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });

    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });

    expect(mockPoll).toHaveBeenCalledWith('r1', {});
  });

  it('treats the polling limit as still processing, not failure', async () => {
    mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
    mockPoll.mockResolvedValue({
      id: 'r1',
      result_video_url: null,
      processing_status: 'processing',
      processing_metadata: {
        video_generation_status: 'processing',
        veo_operation_name: 'operations/veo-123',
      },
    });

    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Video Still Processing',
      expect.stringMatching(/check back/i),
      expect.any(Array),
    );
    expect(Alert.alert).not.toHaveBeenCalledWith(
      'Video Generation Failed',
      expect.any(String),
      expect.any(Array),
    );
  });

  it('passes a dropped-start baseline to polling so an older failure is not mistaken for this job', async () => {
    mockGenerate.mockResolvedValue({
      success: true, startRecovery: { previousRequestedAt: 'previous-attempt' },
    });
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });
    await expect(runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' })).resolves.toBe('completed');
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockPoll).toHaveBeenCalledWith('r1', { startRecovery: { previousRequestedAt: 'previous-attempt' } });
  });

  it('does not report a failed generation when the saved status cannot be read', async () => {
    mockGenerate.mockResolvedValue({ success: true });
    mockPoll.mockResolvedValue(null);
    await expect(runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' })).resolves.toBe('processing');
    expect(Alert.alert).toHaveBeenCalledWith('Video Status Unavailable', expect.stringMatching(/before starting another/i), expect.any(Array));
    expect(Alert.alert).not.toHaveBeenCalledWith('Video Generation Failed', expect.anything(), expect.anything());
  });

  it('uses the video job status when its parent try-on is already completed', async () => {
    mockGenerate.mockResolvedValue({ success: true });
    mockPoll.mockResolvedValue({
      id: 'r1', processing_status: 'completed', result_video_url: null,
      processing_metadata: { video_generation_status: 'processing', veo_operation_name: 'operations/pending' },
    });
    await expect(runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' })).resolves.toBe('processing');
    expect(Alert.alert).toHaveBeenCalledWith('Video Still Processing', expect.any(String), expect.any(Array));
    expect(Alert.alert).not.toHaveBeenCalledWith('Video Generation Failed', expect.anything(), expect.anything());
  });

  it('still reports a confirmed video failure when the parent image is completed', async () => {
    mockGenerate.mockResolvedValue({ success: true });
    mockPoll.mockResolvedValue({
      id: 'r1', processing_status: 'completed', result_video_url: null,
      processing_metadata: { video_generation_status: 'failed' },
    });
    await expect(runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' })).resolves.toBe('failed');
    expect(Alert.alert).toHaveBeenCalledWith('Video Generation Failed', expect.any(String), expect.any(Array));
  });

  it('resumes without submitting another generation', async () => {
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });

    await runBringToLife({
      resultId: 'r1', imageUrl: 'https://i/img.png', resumeOnly: true,
    });

    expect(mockGenerate).not.toHaveBeenCalled();
    expect(mockPoll).toHaveBeenCalledWith('r1', {});
  });

  it('does not require an image to resume an already accepted operation', async () => {
    mockPoll.mockResolvedValue({ id: 'r1', result_video_url: 'https://v/clip.mp4' });

    await runBringToLife({ resultId: 'r1', imageUrl: null, resumeOnly: true });

    expect(mockGenerate).not.toHaveBeenCalled();
    expect(mockPoll).toHaveBeenCalledWith('r1', {});
  });

  it('uses the failure path for a genuinely failed operation', async () => {
    mockGenerate.mockResolvedValue({ success: true, message: 'ok' });
    mockPoll.mockResolvedValue({
      id: 'r1', result_video_url: null, processing_status: 'failed',
    });

    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Video Generation Failed',
      expect.any(String),
      expect.any(Array),
    );
  });

  const answerNewVideoPrompt = (choice: 'Cancel' | 'Make a new video') => {
    (Alert.alert as jest.Mock).mockImplementationOnce((_title, _message, buttons) => {
      (buttons as Array<{ text: string; onPress?: () => void }>).find(b => b.text === choice)?.onPress?.();
    });
  };

  it('asks before making a new video when this look already has one, and stops on cancel', async () => {
    mockGenerate.mockResolvedValue({ success: false, error: 'VIDEO_ALREADY_EXISTS', message: 'exists' });
    answerNewVideoPrompt('Cancel');
    const outcome = await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(outcome).toBe('cancelled');
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockPoll).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('This look already has a video', expect.stringMatching(/1 video credit/), expect.any(Array), expect.any(Object));
  });

  it('makes a new video for the same look when the user confirms', async () => {
    mockGenerate
      .mockResolvedValueOnce({ success: false, error: 'VIDEO_ALREADY_EXISTS', message: 'exists' })
      .mockResolvedValueOnce({ success: true, message: 'started' });
    mockPoll.mockResolvedValue({ result_video_url: 'https://v/new.mp4' });
    answerNewVideoPrompt('Make a new video');
    const outcome = await runBringToLife(
      { resultId: 'r1', imageUrl: 'https://i/scene.png', variationId: 'scene-1' },
      { showSuccessAlert: false },
    );
    expect(outcome).toBe('completed');
    expect(mockGenerate).toHaveBeenCalledTimes(2);
    expect(mockGenerate.mock.calls[0][1]).not.toHaveProperty('forceNew');
    expect(mockGenerate.mock.calls[1][1]).toMatchObject({ variationId: 'scene-1', forceNew: true });
  });

  it('explains when another variation of the look is still being made', async () => {
    mockGenerate.mockResolvedValue({ success: false, error: 'VIDEO_IN_PROGRESS', message: 'busy' });
    const outcome = await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(outcome).toBe('cancelled');
    expect(mockPoll).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('A video is already on the way', expect.any(String));
  });

  it('treats the server in-progress message the same way', async () => {
    const serverMessage = 'Another video for this look is still being made. Try again when it is ready.';
    mockGenerate.mockResolvedValue({ success: false, error: serverMessage, message: serverMessage });
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(Alert.alert).toHaveBeenCalledWith('A video is already on the way', expect.any(String));
  });

  it('routes the Pro-gate (402) message to onUpgrade', async () => {
    const edgeMessage = 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.';
    mockGenerate.mockResolvedValue({ success: false, message: edgeMessage, error: edgeMessage });
    const onUpgrade = jest.fn();
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' }, { onUpgrade });
    const lastCall = (Alert.alert as jest.Mock).mock.calls.at(-1);
    expect(lastCall?.[1]).toBe(edgeMessage);
    const buttons = lastCall![2] as Array<{ text: string; onPress?: () => void }>;
    buttons.find((b) => b.text === 'Upgrade')?.onPress?.();
    expect(onUpgrade).toHaveBeenCalled();
  });

  it('shows an "out of credits" dialog (no Upgrade button) when a Pro allotment is depleted', async () => {
    const edgeMessage =
      "You've used all your AI videos this month. They reset on your renewal date, or grab a Video Pack to keep going.";
    mockGenerate.mockResolvedValue({ success: false, message: edgeMessage, error: edgeMessage });
    const onUpgrade = jest.fn();
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' }, { onUpgrade });
    const lastCall = (Alert.alert as jest.Mock).mock.calls.at(-1);
    expect(lastCall?.[0]).toBe("You're out of video credits");
    expect(lastCall?.[1]).toBe(edgeMessage);
    const buttons = lastCall![2] as Array<{ text: string; onPress?: () => void }>;
    // No "Upgrade" affordance — the user is already Pro.
    expect(buttons.find((b) => b.text === 'Upgrade')).toBeUndefined();
    buttons.find((b) => b.text === 'Get Pack')?.onPress?.();
    expect(onUpgrade).toHaveBeenCalled();
  });

  it('returns cancelled without alerts or callbacks when polling is aborted', async () => {
    const controller = new AbortController();
    mockPoll.mockImplementation((_id, options) => new Promise((resolve) => {
      options.signal.addEventListener('abort', () => resolve(null), { once: true });
    }));
    const onVideoGenerated = jest.fn();
    const onAfterSuccess = jest.fn();

    const run = runBringToLife(
      { resultId: 'r1', imageUrl: null, resumeOnly: true, signal: controller.signal },
      { onVideoGenerated, onAfterSuccess },
    );
    controller.abort();

    await expect(run).resolves.toBe('cancelled');
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(onVideoGenerated).not.toHaveBeenCalled();
    expect(onAfterSuccess).not.toHaveBeenCalled();
  });
});

describe('automatic video resume state', () => {
  it.each([
    ['cancelled', true],
    ['processing', true],
    ['failed', true],
    ['completed', false],
  ] as const)('release decision for %s is %s', (outcome, expected) => {
    expect(shouldReleaseAutoResume(outcome)).toBe(expected);
  });

  it('allows a refresh only while the originally requested canvas id is current', () => {
    expect(canApplyCanvasVideoRefresh('r1', 'r1', 'r1')).toBe(true);
    expect(canApplyCanvasVideoRefresh('r1', 'r2', 'r1')).toBe(false);
    expect(canApplyCanvasVideoRefresh('r1', 'r1', 'r2')).toBe(false);
  });
});

describe('useBringToLife identity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('keeps bringToLife stable, uses latest callbacks, and preserves effect cleanup', async () => {
    let resolveFirstPoll!: (value: unknown) => void;
    const firstPoll = new Promise((resolve) => {
      resolveFirstPoll = resolve;
    });
    mockPoll.mockImplementation((resultId, options) => {
      if (resultId === 'r1') return firstPoll;
      return new Promise((resolve) => {
        options.signal.addEventListener('abort', () => resolve(null), { once: true });
      });
    });
    const oldVideoGenerated = jest.fn();
    const latestVideoGenerated = jest.fn();
    const hookSnapshots: Array<ReturnType<typeof useBringToLife>> = [];
    const signals: Array<{ resultId: string; signal: AbortSignal }> = [];
    const onHook = (value: ReturnType<typeof useBringToLife>) => hookSnapshots.push(value);
    const onSignal = (resultId: string, signal: AbortSignal) => signals.push({ resultId, signal });
    let renderer!: ReactTestRenderer;

    await act(async () => {
      renderer = create(React.createElement(ResumeHarness, {
        resultId: 'r1',
        onVideoGenerated: oldVideoGenerated,
        onHook,
        onSignal,
      }));
      await Promise.resolve();
    });
    const initialBringToLife = hookSnapshots[0].bringToLife;
    expect(hookSnapshots.at(-1)?.isGeneratingVideo).toBe(true);
    expect(mockPoll).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.update(React.createElement(ResumeHarness, {
        resultId: 'r1',
        onVideoGenerated: latestVideoGenerated,
        onHook,
        onSignal,
      }));
      await Promise.resolve();
    });

    expect(hookSnapshots.at(-1)?.bringToLife).toBe(initialBringToLife);
    expect(signals).toHaveLength(1);
    expect(signals[0].signal.aborted).toBe(false);
    expect(mockPoll).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstPoll({ id: 'r1', result_video_url: 'https://videos/clip.mp4' });
      await firstPoll;
      await Promise.resolve();
    });
    expect(oldVideoGenerated).not.toHaveBeenCalled();
    expect(latestVideoGenerated).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.update(React.createElement(ResumeHarness, {
        resultId: 'r2',
        onVideoGenerated: latestVideoGenerated,
        onHook,
        onSignal,
      }));
      await Promise.resolve();
    });
    expect(signals[0].signal.aborted).toBe(true);
    expect(signals[1].resultId).toBe('r2');
    expect(signals[1].signal.aborted).toBe(false);
    expect(mockPoll).toHaveBeenCalledTimes(2);

    await act(async () => renderer.unmount());
    expect(signals[1].signal.aborted).toBe(true);
  });

  it('exposes a cancel action that aborts foreground polling and releases loading state', async () => {
    let pollAborted = false;
    mockPoll.mockImplementation((_resultId, options) => new Promise((resolve) => {
      options.signal.addEventListener('abort', () => {
        pollAborted = true;
        resolve(null);
      }, { once: true });
    }));
    const hookSnapshots: Array<ReturnType<typeof useBringToLife>> = [];

    await act(async () => {
      create(React.createElement(CancelHarness, {
        onHook: (value) => hookSnapshots.push(value),
      }));
      await Promise.resolve();
    });

    expect(hookSnapshots.at(-1)?.isGeneratingVideo).toBe(true);

    await act(async () => {
      hookSnapshots.at(-1)?.cancelBringToLife();
      await Promise.resolve();
    });

    expect(pollAborted).toBe(true);
    expect(hookSnapshots.at(-1)?.isGeneratingVideo).toBe(false);
  });
});
