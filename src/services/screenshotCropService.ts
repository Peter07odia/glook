import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';
import type { VisionAnalysisResult } from '../types/vision';
import { getScreenshotCropRect } from '../features/wardrobe/screenshotCrop';
import { searchItemToWardrobeService } from './searchItemToWardrobeService';

export interface ScreenshotCropInput {
  fashionItemId: string;
  importId: string;
  localImageUri: string;
  fileName: string;
  screenshotUrl: string;
  width?: number;
  height?: number;
  analysis: VisionAnalysisResult | null | undefined;
}

const productFileName = (fileName: string): string => (
  `${fileName.replace(/\.[^.]+$/, '').trim() || 'wardrobe-item'}-product.jpg`
);

/**
 * When identification says the upload is a store screenshot, crops the
 * phone's local copy down to the product photo, uploads it, and makes it the
 * item's photo. Returns the new photo URL, or null when nothing changed.
 * Never throws: any failure keeps the original screenshot.
 */
export async function cropScreenshotToProductPhoto(input: ScreenshotCropInput): Promise<string | null> {
  const rect = getScreenshotCropRect(input.analysis, input.width, input.height);
  if (!rect) return null;

  try {
    const cropped = await manipulateAsync(
      input.localImageUri,
      [{ crop: rect }],
      { compress: 0.9, format: SaveFormat.JPEG },
    );

    const productUrl = await searchItemToWardrobeService.uploadLocalImageToStorage(
      cropped.uri,
      productFileName(input.fileName),
      {
        objectId: `${input.importId}-product`,
        mimeType: 'image/jpeg',
        width: cropped.width,
        height: cropped.height,
      },
    );
    if (!productUrl) return null;

    const { data: current, error: readError } = await supabase
      .from('fashion_items')
      .select('style_attributes')
      .eq('id', input.fashionItemId)
      .single();
    if (readError) throw new Error(readError.message);

    const styleAttributes = (current as { style_attributes?: Record<string, any> | null } | null)
      ?.style_attributes || {};
    const { error: updateError } = await supabase
      .from('fashion_items')
      .update({
        images: [productUrl],
        style_attributes: {
          ...styleAttributes,
          original_image_url: productUrl,
          // Keep the full screenshot on record in case the crop needs redoing.
          screenshot_source: {
            url: input.screenshotUrl,
            productPhotoBox: input.analysis?.productPhotoBox ?? null,
            croppedAt: new Date().toISOString(),
          },
        },
      })
      .eq('id', input.fashionItemId);
    if (updateError) throw new Error(updateError.message);

    logger.info('Cropped screenshot upload to its product photo', {
      fashionItemId: input.fashionItemId,
      rect,
    }, 'wardrobe');
    return productUrl;
  } catch (error) {
    logger.warn('Screenshot crop skipped; keeping the original upload', {
      fashionItemId: input.fashionItemId,
      error: error instanceof Error ? error.message : String(error),
    }, 'wardrobe');
    return null;
  }
}
