jest.mock('../garmentPreparationService', () => ({
  garmentPreparationService: {
    prepare: jest.fn().mockResolvedValue({
      originalImageUrl: 'https://images.example/look.jpg',
      selectedCropUrl: 'https://storage.example/crop.png',
      flatLayUrl: 'https://storage.example/flat.png',
    }),
  },
}));
jest.mock('../../lib/supabase', () => ({
  supabase: {},
  getCurrentUser: jest.fn(),
}));
jest.mock('../../lib/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

import { garmentPreparationService } from '../garmentPreparationService';
import { buildCustomCropPreparationRequest } from '../garmentPreparationModel';
import { searchItemToWardrobeService } from '../searchItemToWardrobeService';

describe('Discover wardrobe preparation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('saves a custom outfit immediately in pending state and prepares it after save', async () => {
    jest.spyOn(searchItemToWardrobeService, 'saveUserUploadedItem').mockResolvedValue({
      success: true,
      message: 'saved',
      itemId: 'fashion-1',
    });
    const request = buildCustomCropPreparationRequest(
      'https://images.example/look.jpg',
      'Selected festival look',
      { x: 0.1, y: 0.1, w: 0.7, h: 0.8 },
    );

    const result = await searchItemToWardrobeService.saveDiscoverSelection(request);

    expect(result.itemId).toBe('fashion-1');
    expect(searchItemToWardrobeService.saveUserUploadedItem).toHaveBeenCalledWith(
      expect.objectContaining({
        uploadedImageUrl: request.sourceImageUrl,
        flatLayStatus: 'pending',
        displayName: request.sourceTitle,
        styleAttributes: expect.objectContaining({
          source_type: 'discover_extraction',
          extraction: expect.objectContaining({ composition: 'custom_outfit' }),
        }),
      }),
      expect.objectContaining({ skipFlatLayTrigger: true, skipCategorization: true }),
    );
    expect(garmentPreparationService.prepare).toHaveBeenCalledWith({
      ...request,
      fashionItemId: 'fashion-1',
    });
  });
});
