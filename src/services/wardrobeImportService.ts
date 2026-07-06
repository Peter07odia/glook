import type {
  WardrobeImportEntry,
  WardrobeImportResult,
  WardrobeImportStage,
} from '../features/wardrobe/wardrobeImportQueue';
import { buildFullImagePreparationRequest } from './garmentPreparationModel';
import { garmentPreparationService } from './garmentPreparationService';
import { searchItemToWardrobeService } from './searchItemToWardrobeService';

interface WardrobeImportDependencies {
  uploadLocalImageToStorage: (
    imageUri: string,
    fileName: string,
    options?: { objectId?: string; mimeType?: string },
  ) => Promise<string | null>;
  saveUserUploadedItem: (
    item: any,
    options?: { skipFlatLayTrigger?: boolean; skipCategorization?: boolean },
  ) => Promise<{ success: boolean; message: string; itemId?: string }>;
  categorizeSavedWardrobeItem: (fashionItemId: string, imageUrl: string) => Promise<void>;
  prepare: (request: any) => Promise<any>;
}

export interface WardrobeImportService {
  importAsset: (
    entry: WardrobeImportEntry,
    onStage: (stage: WardrobeImportStage) => void,
  ) => Promise<WardrobeImportResult>;
}

export const createWardrobeImportService = (
  dependencies: WardrobeImportDependencies,
): WardrobeImportService => ({
  async importAsset(entry, onStage) {
    const fileName = entry.asset.fileName || `${entry.importId}.jpg`;

    onStage('uploading');
    const uploadedUrl = await dependencies.uploadLocalImageToStorage(
      entry.asset.uri,
      fileName,
      {
        objectId: entry.importId,
        mimeType: entry.asset.mimeType || undefined,
      },
    );
    if (!uploadedUrl) {
      throw new Error('Failed to upload image to wardrobe storage');
    }

    onStage('saving');
    const saveResult = await dependencies.saveUserUploadedItem({
      imageUri: entry.asset.uri,
      fileName,
      width: entry.asset.width,
      height: entry.asset.height,
      uploadedImageUrl: uploadedUrl,
      displayName: fileName,
      flatLayStatus: 'pending',
    }, { skipFlatLayTrigger: true, skipCategorization: true });

    if (!saveResult.success || !saveResult.itemId) {
      throw new Error(saveResult.message || 'Failed to save item');
    }

    const itemId = saveResult.itemId;
    void Promise.allSettled([
      dependencies.categorizeSavedWardrobeItem(itemId, uploadedUrl),
      dependencies.prepare({
        ...buildFullImagePreparationRequest({
          sourceImageUrl: uploadedUrl,
          sourceTitle: fileName,
          sourceType: 'user_upload',
          label: fileName,
        }),
        fashionItemId: itemId,
      }),
    ]);

    return { itemId };
  },
});

export const wardrobeImportService = createWardrobeImportService({
  uploadLocalImageToStorage: (imageUri, fileName, options) => (
    searchItemToWardrobeService.uploadLocalImageToStorage(imageUri, fileName, options)
  ),
  saveUserUploadedItem: (item, options) => (
    searchItemToWardrobeService.saveUserUploadedItem(item, options)
  ),
  categorizeSavedWardrobeItem: (fashionItemId, imageUrl) => (
    searchItemToWardrobeService.categorizeSavedWardrobeItem(fashionItemId, imageUrl)
  ),
  prepare: request => garmentPreparationService.prepare(request),
});
