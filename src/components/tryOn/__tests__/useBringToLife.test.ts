import { Alert } from 'react-native';
import {
  canApplyCanvasVideoRefresh,
  runBringToLife,
  shouldReleaseAutoResume,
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

  it('short-circuits on VIDEO_ALREADY_EXISTS without polling', async () => {
    mockGenerate.mockResolvedValue({ success: false, error: 'VIDEO_ALREADY_EXISTS', message: 'exists' });
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(mockPoll).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Video Already Exists', expect.any(String));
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
