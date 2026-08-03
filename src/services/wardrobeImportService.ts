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
    options?: { objectId?: string; mimeType?: string; width?: number; height?: number },
  ) => Promise<string | null>;
  saveUserUploadedItem: (
    item: any,
    options?: { skipFlatLayTrigger?: boolean; skipCategorization?: boolean },
  ) => Promise<{ success: boolean; message: string; itemId?: string }>;
  categorizeSavedWardrobeItem: (
    fashionItemId: string,
    imageUrl: string,
    currentName?: string,
  ) => Promise<void>;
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
        width: entry.asset.width,
        height: entry.asset.height,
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

    // Keep the pending card visible until identity metadata has settled. The
    // queue's persistence revision then reloads the enriched database record.
    onStage('identifying');
    await Promise.allSettled([
      dependencies.categorizeSavedWardrobeItem(itemId, uploadedUrl, fileName),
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
  categorizeSavedWardrobeItem: (fashionItemId, imageUrl, currentName) => (
    searchItemToWardrobeService.categorizeSavedWardrobeItem(fashionItemId, imageUrl, currentName)
  ),
  prepare: request => garmentPreparationService.prepare(request),
});
