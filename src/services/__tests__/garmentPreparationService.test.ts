jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}));

import { supabase } from '../../lib/supabase';
import { garmentPreparationService } from '../garmentPreparationService';
import { buildCustomCropPreparationRequest } from '../garmentPreparationModel';

describe('garment preparation service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns a server-prepared selected crop and flat lay for a Discover crop', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        results: {
          originalImageUrl: 'https://images.example/look.jpg',
          selectedCropUrl: 'https://storage.example/selection.png',
          flatLayUrl: 'https://storage.example/flat-lay.png',
        },
        metadata: { safety_status: 'allowed' },
      },
      error: null,
    });
    const request = buildCustomCropPreparationRequest(
      'https://images.example/look.jpg',
      'Summer look',
      { x: 0.1, y: 0.2, w: 0.6, h: 0.7 },
    );

    const asset = await garmentPreparationService.prepare(request);

    expect(supabase.functions.invoke).toHaveBeenCalledWith('item-flat-lay-conversion', {
      body: expect.objectContaining({
        originalImageUrl: request.sourceImageUrl,
        itemKind: 'outfit_set',
        selection: expect.objectContaining({ mode: 'custom_crop', composition: 'custom_outfit' }),
      }),
    });
    expect(asset).toMatchObject({
      originalImageUrl: request.sourceImageUrl,
      selectedCropUrl: 'https://storage.example/selection.png',
      flatLayUrl: 'https://storage.example/flat-lay.png',
      composition: 'custom_outfit',
      selection: request.selection,
    });
  });

  it('throws preparation failures before Try On can continue', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: false, error: 'Selected region does not contain a garment.' },
      error: null,
    });

    await expect(
      garmentPreparationService.prepare(buildCustomCropPreparationRequest(
        'https://images.example/look.jpg',
        'Look',
        { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
      )),
    ).rejects.toThrow('Selected region does not contain a garment.');
  });

  it('reuses an already-prepared flat lay without invoking the conversion job', async () => {
    // A wardrobe item that was already prepared carries its flat-lay URL.
    // Re-running the Gemini conversion would waste the user's tokens.
    const asset = await garmentPreparationService.prepare({
      sourceImageUrl: 'https://storage.example/original.jpg',
      sourceTitle: 'Grey Blazer',
      sourceType: 'user_upload',
      composition: 'single_piece',
      label: 'Grey Blazer',
      preparedFlatLayUrl: 'https://storage.example/existing-flat-lay.png',
    });

    expect(supabase.functions.invoke).not.toHaveBeenCalled();
    expect(asset).toMatchObject({
      originalImageUrl: 'https://storage.example/original.jpg',
      flatLayUrl: 'https://storage.example/existing-flat-lay.png',
      composition: 'single_piece',
      label: 'Grey Blazer',
    });
  });

  it('still runs the conversion job when no prepared flat lay is provided', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        results: {
          originalImageUrl: 'https://images.example/item.jpg',
          flatLayUrl: 'https://storage.example/new-flat-lay.png',
        },
      },
      error: null,
    });

    await garmentPreparationService.prepare({
      sourceImageUrl: 'https://images.example/item.jpg',
      sourceTitle: 'New Item',
      sourceType: 'user_upload',
      composition: 'single_piece',
      label: 'New Item',
    });

    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  });
});
