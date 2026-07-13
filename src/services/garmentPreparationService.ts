import { supabase } from '../lib/supabase';
import type {
  GarmentPreparationRequest,
  PreparedGarmentAsset,
} from './garmentPreparationModel';
import { toFlatLayConversionPayload } from './garmentPreparationModel';

class GarmentPreparationService {
  async prepare(request: GarmentPreparationRequest): Promise<PreparedGarmentAsset> {
    // Already prepared (e.g. a wardrobe item with a completed flat-lay): reuse
    // the existing asset instead of paying for another conversion job.
    if (request.preparedFlatLayUrl) {
      return {
        originalImageUrl: request.sourceImageUrl,
        flatLayUrl: request.preparedFlatLayUrl,
        composition: request.composition,
        label: request.label,
        members: request.members,
        selection: request.selection,
        metadata: null,
      };
    }

    const { data, error } = await supabase.functions.invoke('item-flat-lay-conversion', {
      body: toFlatLayConversionPayload(request),
    });

    if (error || data?.success === false) {
      let serverMessage = data?.error;
      if (!serverMessage && error?.context && typeof error.context.text === 'function') {
        try {
          const contextBody = JSON.parse(await error.context.text());
          serverMessage = contextBody?.error;
        } catch {
          // The transport message below is sufficient when the response is not JSON.
        }
      }
      throw new Error(serverMessage || error?.message || 'Unable to prepare this item.');
    }

    const flatLayUrl = data?.results?.flatLayUrl;
    if (!flatLayUrl) {
      throw new Error('Preparation completed without a usable garment image.');
    }

    return {
      originalImageUrl: data.results.originalImageUrl || request.sourceImageUrl,
      selectedCropUrl: data.results.selectedCropUrl || undefined,
      flatLayUrl,
      composition: request.composition,
      label: request.label,
      members: request.members,
      selection: request.selection,
      metadata: data.metadata || null,
    };
  }
}

export const garmentPreparationService = new GarmentPreparationService();
