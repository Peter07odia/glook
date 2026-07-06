import type { WardrobeImportEntry } from '../../features/wardrobe/wardrobeImportQueue';
import { createWardrobeImportService } from '../wardrobeImportService';

const entry: WardrobeImportEntry = {
  importId: 'import-stable-123',
  batchId: 'batch-1',
  source: 'bulk',
  status: 'queued',
  asset: {
    uri: 'file://coat.png',
    fileName: 'coat.png',
    mimeType: 'image/png',
    width: 1000,
    height: 1400,
  },
};

describe('wardrobeImportService', () => {
  it('uploads, saves, then starts background categorization and preparation', async () => {
    const uploadLocalImageToStorage = jest.fn().mockResolvedValue('https://storage/coat.png');
    const saveUserUploadedItem = jest.fn().mockResolvedValue({
      success: true,
      message: 'saved',
      itemId: 'fashion-item-1',
    });
    const categorizeSavedWardrobeItem = jest.fn().mockResolvedValue(undefined);
    const prepare = jest.fn().mockResolvedValue(undefined);
    const service = createWardrobeImportService({
      uploadLocalImageToStorage,
      saveUserUploadedItem,
      categorizeSavedWardrobeItem,
      prepare,
    });
    const stages: string[] = [];

    const result = await service.importAsset(entry, stage => stages.push(stage));

    expect(result).toEqual({ itemId: 'fashion-item-1' });
    expect(stages).toEqual(['uploading', 'saving']);
    expect(uploadLocalImageToStorage).toHaveBeenCalledWith(
      'file://coat.png',
      'coat.png',
      { objectId: 'import-stable-123', mimeType: 'image/png' },
    );
    expect(saveUserUploadedItem).toHaveBeenCalledWith(expect.objectContaining({
      imageUri: 'file://coat.png',
      fileName: 'coat.png',
      uploadedImageUrl: 'https://storage/coat.png',
      flatLayStatus: 'pending',
    }), { skipFlatLayTrigger: true, skipCategorization: true });
    expect(categorizeSavedWardrobeItem).toHaveBeenCalledWith(
      'fashion-item-1',
      'https://storage/coat.png',
    );
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({
      fashionItemId: 'fashion-item-1',
      sourceImageUrl: 'https://storage/coat.png',
      sourceType: 'user_upload',
    }));
  });

  it('does not save when upload fails', async () => {
    const saveUserUploadedItem = jest.fn();
    const service = createWardrobeImportService({
      uploadLocalImageToStorage: jest.fn().mockResolvedValue(null),
      saveUserUploadedItem,
      categorizeSavedWardrobeItem: jest.fn(),
      prepare: jest.fn(),
    });

    await expect(service.importAsset(entry, jest.fn())).rejects.toThrow(
      'Failed to upload image to wardrobe storage',
    );
    expect(saveUserUploadedItem).not.toHaveBeenCalled();
  });

  it('surfaces the persistence message and skips background work when save fails', async () => {
    const categorizeSavedWardrobeItem = jest.fn();
    const prepare = jest.fn();
    const service = createWardrobeImportService({
      uploadLocalImageToStorage: jest.fn().mockResolvedValue('https://storage/coat.png'),
      saveUserUploadedItem: jest.fn().mockResolvedValue({
        success: false,
        message: 'Wardrobe is unavailable',
      }),
      categorizeSavedWardrobeItem,
      prepare,
    });

    await expect(service.importAsset(entry, jest.fn())).rejects.toThrow('Wardrobe is unavailable');
    expect(categorizeSavedWardrobeItem).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });
});
