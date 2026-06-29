import { Alert } from 'react-native';
import { runBringToLife } from '../useBringToLife';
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

    await runBringToLife(
      { resultId: 'r1', imageUrl: 'https://i/img.png' },
      { onVideoGenerated, onAfterSuccess },
    );

    expect(mockGenerate).toHaveBeenCalledWith('r1', expect.objectContaining({ imageUrl: 'https://i/img.png' }));
    expect(mockPoll).toHaveBeenCalledWith('r1');
    expect(onVideoGenerated).toHaveBeenCalled();
    // onAfterSuccess fires via the success Alert's button onPress:
    const successCall = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Success!');
    (successCall![2] as Array<{ onPress?: () => void }>)[0].onPress?.();
    expect(onAfterSuccess).toHaveBeenCalled();
  });

  it('short-circuits on VIDEO_ALREADY_EXISTS without polling', async () => {
    mockGenerate.mockResolvedValue({ success: false, error: 'VIDEO_ALREADY_EXISTS', message: 'exists' });
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' });
    expect(mockPoll).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Video Already Exists', expect.any(String));
  });

  it('routes the Pro-gate (402) message to onUpgrade', async () => {
    mockGenerate.mockResolvedValue({ success: false, message: 'AI videos are a Pro feature. Upgrade to continue.' });
    const onUpgrade = jest.fn();
    await runBringToLife({ resultId: 'r1', imageUrl: 'https://i/img.png' }, { onUpgrade });
    const lastCall = (Alert.alert as jest.Mock).mock.calls.at(-1);
    const buttons = lastCall![2] as Array<{ text: string; onPress?: () => void }>;
    buttons.find((b) => b.text === 'Upgrade')?.onPress?.();
    expect(onUpgrade).toHaveBeenCalled();
  });
});
