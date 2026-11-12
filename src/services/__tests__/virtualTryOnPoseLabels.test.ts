import { getPoseLabel, POSE_PROMPT_DESCRIPTIONS } from '../../constants/poses';
import { virtualTryOnService } from '../virtualTryOnService';
import { getCurrentUser, supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  getCurrentUser: jest.fn(),
  supabase: { functions: { invoke: jest.fn() }, from: jest.fn() },
}));

jest.mock('../../lib/networkDebug', () => ({
  NetworkDebugger: { logRequest: jest.fn(), checkNetworkHealth: jest.fn() },
}));

const poseName = 'Arms open, palms up';
const posePrompt = POSE_PROMPT_DESCRIPTIONS[poseName];

describe('pose labels', () => {
  it.each(Object.entries(POSE_PROMPT_DESCRIPTIONS))(
    'displays the short name for previously saved %s prompts',
    (name, prompt) => {
      expect(getPoseLabel(prompt)).toBe(name);
      expect(getPoseLabel(name)).toBe(name);
    },
  );

  it('preserves other existing pose names', () => {
    expect(getPoseLabel('Sitting on a stool')).toBe('Sitting on a stool');
    expect(getPoseLabel('Arms crossed')).toBe('Arms crossed');
  });

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1', result_image_url: 'https://img/current.png',
    } as any);
    jest.spyOn(virtualTryOnService as any, 'ensureBaseVariation').mockResolvedValue(null);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it.each([poseName, posePrompt])(
    'sends a detailed instruction but persists a short label for input %s',
    async (input) => {
      (supabase.functions.invoke as jest.Mock).mockResolvedValue({
        data: { success: true, data: {
          variationImageUrl: 'https://img/pose.png', persisted: true,
          variation: { variation_type: 'pose', variation_value: poseName },
        } },
        error: null,
      });

      const result = await virtualTryOnService.generatePoseVariation('result-1', input);

      expect(supabase.functions.invoke).toHaveBeenCalledWith(
        'gemini-virtual-tryon',
        { body: expect.objectContaining({
          targetPose: posePrompt,
          variationValue: poseName,
          variationMetadata: { pose: poseName },
        }) },
      );
      expect(result.success).toBe(true);
      expect(result.variation?.variation_value).toBe(poseName);
    },
  );

  it('saves the short label locally when the server returns only an image', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, data: { variationImageUrl: 'https://img/pose.png' } },
      error: null,
    });
    const save = jest.spyOn(virtualTryOnService as any, 'saveVariationSnapshot')
      .mockResolvedValue({ variation_value: poseName });
    jest.spyOn(virtualTryOnService, 'updateTryOnImage').mockResolvedValue(undefined);

    const result = await virtualTryOnService.generatePoseVariation('result-1', poseName);

    expect(save).toHaveBeenCalledWith(
      'user-1', 'result-1', 'pose', poseName, 'https://img/pose.png', { pose: poseName },
    );
    expect(result.success).toBe(true);
  });
});
