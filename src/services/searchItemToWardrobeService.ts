import { supabase } from '../lib/supabase';
import { usableProductDescription } from '../features/wardrobe/productDescription';
import { getCurrentUser } from '../lib/supabase';
import { logger } from '../lib/logger';
import { pipelineLogsEnabled } from '../lib/debugLogging';
import { itemCategorizationService } from './itemCategorizationService';
import { VisionAnalysisResult } from '../types/vision';
import type { WardrobeCatalogFacts } from './wardrobeSavePayload';
import { normalizeItemTarget } from '../lib/personalization';
import { normalizeItemSafetyStatus, type ItemSafetyStatus } from '../lib/itemSafety';
import { garmentPreparationService } from './garmentPreparationService';
import type { GarmentPreparationRequest, PreparedGarmentAsset } from './garmentPreparationModel';
import { detectOutfitSetFromText } from './itemSetDetection';
import { cleanSearchTitle, looksLikeJunkName } from './wardrobeNameUtils';
import { extractBrandFromText } from './brandExtraction';
import { buildWardrobeUploadMetadata, type WardrobeUploadOptions } from './wardrobeUploadModel';
import {
  EMERGENCY_WARDROBE_UPLOAD_BYTES,
  prepareWardrobeImageUpload,
} from './wardrobeImageUploadPreparation';

const pipelineLog = (...args: any[]) => {
  if (pipelineLogsEnabled) {
    console.log('[WardrobePipeline]', ...args);
  }
};

const RESERVED_BRAND_TAGS = new Set(['search', 'web', 'database']);
const UNKNOWN_BRAND_VALUES = new Set(['unknown', 'unknown brand', 'fashion item']);

function normalizeBrandCandidate(value?: string | null): string | null {
  const brand = value?.trim();
  if (!brand) return null;
  if (UNKNOWN_BRAND_VALUES.has(brand.toLowerCase())) return null;
  return extractBrandFromText(brand) || brand;
}

interface SearchResultItem {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  url?: string;
  savedAt?: string;
  description?: string;
  /** Every product photo, the main one first (shopping catalog products). */
  images?: string[];
  /** Catalog facts; when they name the category, the item is not re-categorised by AI. */
  catalog?: WardrobeCatalogFacts;
}

interface SavedWardrobeItem {
  id: string;
  membership_id: string;
  is_favorite: boolean;
  name: string;
  image_url: string;
  /** Every stored photo, the main one first (shopping products keep several angles). */
  image_urls?: string[];
  /** The retailer's product description, when the item came from a shop. */
  description?: string | null;
  flat_lay_url?: string;
  flat_lay_processing_status?: 'pending' | 'processing' | 'completed' | 'failed';
  safety_status?: ItemSafetyStatus;
  safety_reason?: string | null;
  safety_metadata?: Record<string, any> | null;
  safety_checked_at?: string | null;
  price?: number;
  brand?: string;
  original_url?: string;
  source_type: 'search' | 'user_upload' | 'discover_extraction';
  category_type?: 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories';
  category_override?: 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories' | null;
  name_override?: string | null;
  brand_override?: string | null;
  // Personal colour/season/occasion tags; a missing key means "use the AI values".
  // Stylist overrides (Gem): formality/warmth 1-5 and gender.
  attribute_overrides?:
    | (Partial<Record<'colors' | 'seasons' | 'occasions', string[]>> & {
        formality?: number;
        warmth?: number;
        gender?: 'male' | 'female' | 'unisex';
      })
    | null;
  gender_target?: 'male' | 'female' | 'unisex' | 'unknown';
  supabase_category_name?: string | null;
  categorization_confidence?: number;
  ai_analysis?: VisionAnalysisResult | null;
  style_attributes?: Record<string, any> | null;
  created_at?: string; // Added for VirtualChangingRoom
}

interface UserUploadedItem {
  imageUri: string;
  fileName: string;
  width?: number;
  height?: number;
  uploadedImageUrl?: string;
  analysis?: VisionAnalysisResult | null;
  keywords?: string[];
  brandHints?: string[];
  flatLayUrl?: string | null;
  flatLayStatus?: 'pending' | 'processing' | 'completed' | 'failed';
  flatLayMetadata?: Record<string, any> | null;
  safetyStatus?: ItemSafetyStatus;
  safetyReason?: string | null;
  safetyMetadata?: Record<string, any> | null;
  safetyCheckedAt?: string | null;
  styleAttributes?: Record<string, any> | null;
  displayName?: string;
  description?: string;
}

interface FlatLayConversionResult {
  status: 'processing' | 'completed' | 'failed';
  flatLayUrl?: string | null;
  error?: string | null;
  metadata?: Record<string, any> | null;
}

class SearchItemToWardrobeService {
  /** The wardrobe category a catalog product names, or undefined when it does not say. */
  private catalogCategoryType(item: SearchResultItem): SavedWardrobeItem['category_type'] | undefined {
    const catalog = item.catalog;
    if (!catalog) return undefined;
    if (catalog.kind === 'footwear') return 'footwear';
    if (catalog.kind === 'accessories') return 'accessories';
    return this.normalizeWardrobeCategoryType(catalog.category);
  }

  private normalizeWardrobeCategoryType(rawCategory: string | null | undefined): SavedWardrobeItem['category_type'] | undefined {
    if (!rawCategory) {
      return undefined;
    }

    const normalized = rawCategory.toLowerCase().trim();

    if (normalized === 'outfit_set' || normalized === 'set' || normalized === 'sets') {
      return 'outfit_set';
    }

    if (['tops', 'top', 'shirt', 'blouse', 'sweater', 'hoodie'].includes(normalized)) {
      return 'tops';
    }

    if (['bottoms', 'bottom', 'pants', 'pant', 'jeans', 'shorts', 'skirt', 'trousers', 'leggings'].includes(normalized)) {
      return 'bottoms';
    }

    if (['outerwear', 'jacket', 'coat', 'blazer', 'cardigan'].includes(normalized)) {
      return 'outerwear';
    }

    if (['dresses', 'dress', 'gown', 'jumpsuits', 'jumpsuit', 'rompers', 'romper', 'playsuits', 'playsuit'].includes(normalized)) {
      return 'dresses';
    }

    if (
      ['footwear', 'shoe', 'shoes', 'sneakers', 'sneaker', 'boots', 'boot', 'heels', 'heel', 'sandals', 'sandal'].includes(normalized)
    ) {
      return 'footwear';
    }

    const accessoryAliases = [
      'accessory',
      'accessories',
      'bag',
      'bags',
      'purse',
      'handbag',
      'backpack',
      'clutch',
      'tote',
      'satchel',
      'crossbody',
      'messenger',
      'duffle',
      'wallet',
      'jewelry',
      'jewellery',
      'necklace',
      'earring',
      'bracelet',
      'ring',
      'watch',
      'sunglasses',
      'glasses',
      'hat',
      'cap',
      'scarf',
      'belt',
      'glove'
    ];

    if (accessoryAliases.some(alias => normalized === alias || normalized.includes(alias))) {
      return 'accessories';
    }

    return undefined;
  }

  private buildOutfitSetStyleAttributes(
    current: Record<string, any>,
    detection: ReturnType<typeof detectOutfitSetFromText>,
  ): Record<string, any> {
    if (!detection.isSet) {
      return current;
    }

    return {
      ...current,
      categoryType: 'outfit_set',
      extraction: {
        ...(current.extraction || {}),
        kind: 'set',
        source: detection.reason || 'title_rule',
        matchedKeyword: detection.matchedKeyword || null,
      },
      categorization: {
        ...(current.categorization || {}),
        categoryType: 'outfit_set',
        supabaseCategoryName: current.categorization?.supabaseCategoryName || 'sets',
      },
    };
  }

  /**
   * Ensure we have a valid authenticated session
   */
  private async ensureValidSession(): Promise<{ session: any; error: any }> {
    try {
      // First try to get the current session
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      if (sessionError) {
        return { session: null, error: sessionError };
      }
      
      if (!session) {
        return { session: null, error: new Error('No active session') };
      }
      
      // Check if the session is still valid (not expired)
      const now = Math.floor(Date.now() / 1000);
      if (session.expires_at && session.expires_at < now) {
        logger.info('Session expired, attempting refresh', {}, 'wardrobe');
        
        // Try to refresh the session
        const { data: { session: refreshedSession }, error: refreshError } = await supabase.auth.refreshSession();
        
        if (refreshError || !refreshedSession) {
          return { session: null, error: refreshError || new Error('Failed to refresh session') };
        }
        
        return { session: refreshedSession, error: null };
      }
      
      return { session, error: null };
    } catch (error) {
      logger.error('Error ensuring valid session', error, 'wardrobe');
      return { session: null, error };
    }
  }
  
  /**
   * Upload local image file to Supabase storage
   * Public method for chat image uploads and user-uploaded wardrobe items
   */
  async uploadLocalImageToStorage(
    imageUri: string,
    fileName: string,
    options?: WardrobeUploadOptions,
  ): Promise<string | null> {
    try {
      logger.info('Starting local image upload to storage', { imageUri, fileName }, 'wardrobe');

      // Ensure we have a valid session
      const { session, error: sessionError } = await this.ensureValidSession();
      if (sessionError || !session?.access_token) {
        logger.error('No valid session for storage upload', { sessionError }, 'wardrobe');
        return null;
      }

      logger.info('Valid session found for upload', {
        userId: session.user.id,
        expiresAt: session.expires_at
      }, 'wardrobe');

      const preparationInput = {
        imageUri,
        fileName,
        mimeType: options?.mimeType,
        width: options?.width,
        height: options?.height,
      };
      let preparedImage = await prepareWardrobeImageUpload(preparationInput);
      let uploadMetadata = buildWardrobeUploadMetadata(session.user.id, preparedImage.fileName, {
        ...options,
        mimeType: preparedImage.contentType,
      });

      logger.info('Uploading user image to Supabase storage', {
        fileName: uploadMetadata.objectPath,
        size: preparedImage.bytes.length,
        originalSize: preparedImage.originalByteLength,
        optimized: preparedImage.optimized,
        sessionId: session.user.id
      }, 'wardrobe');

      // Upload to user-wardrobe-items bucket
      let { data, error } = await supabase.storage
        .from('user-wardrobe-items')
        .upload(uploadMetadata.objectPath, preparedImage.bytes, {
          contentType: uploadMetadata.contentType,
          cacheControl: '3600',
          upsert: false
        });

      const uploadTooLarge = Number((error as any)?.statusCode) === 413
        || /exceeded the maximum allowed size/i.test(error?.message || '');
      if (error && uploadTooLarge && preparedImage.bytes.length > EMERGENCY_WARDROBE_UPLOAD_BYTES) {
        logger.warn('Wardrobe image exceeded storage limit; retrying with stronger compression', {
          originalSize: preparedImage.originalByteLength,
          attemptedSize: preparedImage.bytes.length,
        }, 'wardrobe');
        preparedImage = await prepareWardrobeImageUpload(
          preparationInput,
          EMERGENCY_WARDROBE_UPLOAD_BYTES,
        );
        uploadMetadata = buildWardrobeUploadMetadata(session.user.id, preparedImage.fileName, {
          ...options,
          mimeType: preparedImage.contentType,
        });
        ({ data, error } = await supabase.storage
          .from('user-wardrobe-items')
          .upload(uploadMetadata.objectPath, preparedImage.bytes, {
            contentType: uploadMetadata.contentType,
            cacheControl: '3600',
            upsert: false,
          }));
      }

      if (error) {
        logger.error('Failed to upload user image to storage', {
          error: error.message,
          statusCode: (error as any).statusCode,
          attemptedSize: preparedImage.bytes.length,
          originalSize: preparedImage.originalByteLength,
          details: error
        }, 'wardrobe');
        return null;
      }

      logger.info('Upload successful', { data }, 'wardrobe');

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('user-wardrobe-items')
        .getPublicUrl(uploadMetadata.objectPath);

      logger.info('User image uploaded successfully', {
        fileName: uploadMetadata.objectPath,
        publicUrl: publicUrlData.publicUrl,
      }, 'wardrobe');
      return publicUrlData.publicUrl;

    } catch (error) {
      logger.error('Error uploading local image to storage', error, 'wardrobe');
      return null;
    }
  }

  /**
   * Download and upload image to Supabase storage
   */
  private async uploadImageToStorage(imageUrl: string, itemId: string): Promise<string | null> {
    try {
      logger.info('Starting image upload to storage', { imageUrl, itemId }, 'wardrobe');
      
      // Ensure we have a valid session
      const { session, error: sessionError } = await this.ensureValidSession();
      if (sessionError || !session?.access_token) {
        logger.error('No valid session for storage upload', { sessionError }, 'wardrobe');
        return null;
      }
      
      logger.info('Valid session found for upload', { 
        userId: session.user.id,
        expiresAt: session.expires_at
      }, 'wardrobe');
      
      // Download the image
      const response = await fetch(imageUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.status}`);
      }
      
      // Get the content type and validate it's an image
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        throw new Error(`Invalid content type: ${contentType}`);
      }
      
      logger.info('Downloaded image', { contentType, size: response.headers.get('content-length') }, 'wardrobe');
      
      // Convert to Uint8Array for better React Native compatibility
      const arrayBuffer = await response.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      
      const fileExtension = this.getFileExtension(imageUrl) || 'jpg';
      const fileName = `search-item-${itemId}-${Date.now()}.${fileExtension}`;
      
      logger.info('Uploading to Supabase storage', { 
        fileName, 
        contentType, 
        size: uint8Array.length,
        sessionId: session.user.id
      }, 'wardrobe');
      
      // Upload to Supabase storage with explicit authorization
      const { data, error } = await supabase.storage
        .from('search-images')
        .upload(fileName, uint8Array, {
          contentType: contentType,
          cacheControl: '3600',
          upsert: false
        });
      
      if (error) {
        logger.error('Failed to upload image to storage', { 
          error: error.message, 
          statusCode: (error as any).statusCode,
          details: error 
        }, 'wardrobe');
        return null;
      }
      
      logger.info('Upload successful', { data }, 'wardrobe');
      
      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('search-images')
        .getPublicUrl(fileName);
      
      logger.info('Image uploaded successfully', { fileName, publicUrl: publicUrlData.publicUrl }, 'wardrobe');
      return publicUrlData.publicUrl;
      
    } catch (error) {
      logger.error('Error uploading image to storage', error, 'wardrobe');
      return null;
    }
  }

  private isSupabaseStorageUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.endsWith('.supabase.co') &&
        parsed.pathname.includes('/storage/v1/object/public/');
    } catch {
      return false;
    }
  }

  /**
   * Return an image URL that the try-on Edge Function can fetch reliably.
   *
   * Merchant/CDN product URLs can render in React Native but still return 400
   * from the Supabase Edge runtime. Before try-on, mirror those external URLs
   * into our public `search-images` bucket and send Gemini the Supabase URL.
   */
  async ensureTryOnImageUrl(imageUrl: string, itemId: string): Promise<string | null> {
    if (!imageUrl) {
      return null;
    }

    if (this.isSupabaseStorageUrl(imageUrl)) {
      return imageUrl;
    }

    if (!/^https?:\/\//i.test(imageUrl)) {
      return imageUrl;
    }

    const safeItemId = itemId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) || 'item';
    return await this.uploadImageToStorage(imageUrl, `tryon-source-${safeItemId}`);
  }
  
  /**
   * Extract file extension from URL
   */
  private getFileExtension(url: string): string | null {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const extension = pathname.split('.').pop()?.toLowerCase();
      
      // Common image extensions
      const validExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
      return validExtensions.includes(extension || '') ? extension : null;
    } catch {
      return null;
    }
  }
  
  /**
   * Parse price string to number
   */
  private parsePrice(priceString?: string): number | null {
    if (!priceString) return null;
    
    // Remove currency symbols and extract number
    const cleaned = priceString.replace(/[$€£¥₹,]/g, '').trim();
    const price = parseFloat(cleaned);
    
    return isNaN(price) ? null : price;
  }

  private normalizeFlatLayForPersistence(item: UserUploadedItem): {
    flatLayUrl: string | null;
    flatLayProcessingStatus: 'pending' | 'processing' | 'completed' | 'failed';
    flatLayMetadata: Record<string, any> | null;
  } {
    const metadata = item.flatLayMetadata ? { ...item.flatLayMetadata } : null;

    if (item.flatLayStatus === 'completed' && item.flatLayUrl) {
      return {
        flatLayUrl: item.flatLayUrl,
        flatLayProcessingStatus: 'completed',
        flatLayMetadata: metadata,
      };
    }

    if (item.flatLayStatus === 'failed') {
      return {
        flatLayUrl: null,
        flatLayProcessingStatus: 'failed',
        flatLayMetadata: metadata,
      };
    }

    if (item.flatLayStatus === 'processing') {
      return {
        flatLayUrl: item.flatLayUrl || null,
        flatLayProcessingStatus: 'processing',
        flatLayMetadata: metadata,
      };
    }

    return {
      flatLayUrl: null,
      flatLayProcessingStatus: 'pending',
      flatLayMetadata: metadata,
    };
  }

  private normalizeSafetyForPersistence(item: UserUploadedItem): {
    safetyStatus: ItemSafetyStatus;
    safetyReason: string | null;
    safetyMetadata: Record<string, any> | null;
    safetyCheckedAt: string | null;
  } {
    const flatLayMetadata = item.flatLayMetadata || {};
    const nestedSafety = (flatLayMetadata as any).safety || {};
    const safetyStatus = normalizeItemSafetyStatus(
      item.safetyStatus ||
        (flatLayMetadata as any).safety_status ||
        nestedSafety.status,
    );
    const safetyReason =
      item.safetyReason ||
      (flatLayMetadata as any).safety_reason ||
      nestedSafety.reason ||
      null;
    const safetyMetadata =
      item.safetyMetadata ||
      (nestedSafety && Object.keys(nestedSafety).length > 0 ? nestedSafety : null);
    const safetyCheckedAt =
      item.safetyCheckedAt ||
      (flatLayMetadata as any).safety_checked_at ||
      nestedSafety.checkedAt ||
      null;

    return {
      safetyStatus,
      safetyReason: typeof safetyReason === 'string' && safetyReason.trim()
        ? safetyReason.trim()
        : null,
      safetyMetadata,
      safetyCheckedAt: typeof safetyCheckedAt === 'string' ? safetyCheckedAt : null,
    };
  }
  
  /**
   * Create fashion item in database
   */
  private async createFashionItem(item: SearchResultItem, imageUrl: string): Promise<string | null> {
    try {
      // Ensure we have a valid session for database operations
      const { session, error: sessionError } = await this.ensureValidSession();
      if (sessionError || !session) {
        logger.error('No valid session for database operation', { sessionError }, 'wardrobe');
        return null;
      }

      let searchStyleAttributes: Record<string, any> = {
        source: item.source,
        original_url: item.url,
        search_id: item.id,
        source_title: item.title,
        added_to_wardrobe_at: new Date().toISOString()
      };
      const outfitSetDetection = detectOutfitSetFromText({
        name: item.title,
        description: `${item.title} from ${item.brand || 'search'}`,
      });
      searchStyleAttributes = this.buildOutfitSetStyleAttributes(
        searchStyleAttributes,
        outfitSetDetection,
      );

      const cleanedTitle = cleanSearchTitle(item.title);

      const resolvedBrand = extractBrandFromText(item.title)
        || normalizeBrandCandidate(item.brand)
        || undefined;

      // A catalog product already says what it is: keep its photos and facts.
      // A set keeps the set categorisation detected from its title.
      const catalogCategory = outfitSetDetection.isSet ? undefined : this.catalogCategoryType(item);
      const catalogGender = item.catalog?.department === 'men' ? 'male' as const
        : item.catalog?.department === 'women' ? 'female' as const
        : undefined;
      const extraPhotos = (item.images ?? []).filter(url => url !== item.image && url !== imageUrl);
      if (item.catalog) {
        searchStyleAttributes = {
          ...searchStyleAttributes,
          catalog: item.catalog,
          ...(catalogCategory
            ? {
                categorization: {
                  ...(searchStyleAttributes.categorization ?? {}),
                  categoryType: catalogCategory,
                  ...(item.catalog.currentColor ? { colors: { primary: item.catalog.currentColor.toLowerCase() } } : {}),
                  source: 'catalog',
                },
              }
            : {}),
        };
      }

      const fashionItemData = {
        name: cleanedTitle,
        description: item.description?.trim() || `${item.title} from ${item.brand || 'search'}`,
        price: this.parsePrice(item.price),
        original_price: this.parsePrice(item.originalPrice),
        currency: 'USD',
        // The stored main photo first, then the product's other angles.
        images: [imageUrl, ...extraPhotos],
        gender_target: catalogGender ?? ('unknown' as const),
        tags: ['search', item.source, resolvedBrand].filter(Boolean),
        flat_lay_processing_status: 'pending' as const,
        style_attributes: searchStyleAttributes,
        is_active: true
      };
      
      logger.info('Creating fashion item in database', { 
        name: fashionItemData.name,
        userId: session.user.id,
        imageUrl,
        hasImages: Array.isArray(fashionItemData.images) && fashionItemData.images.length > 0
      }, 'wardrobe');
      
      const { data, error } = await supabase
        .from('fashion_items')
        .insert(fashionItemData)
        .select()
        .single();
      
      if (error) {
        logger.error('Failed to create fashion item', { 
          error: error.message,
          code: error.code,
          details: error,
          data: fashionItemData
        }, 'wardrobe');
        return null;
      }
      
      if (!data) {
        logger.error('Fashion item insert returned no row', {
          fashionItemData,
          userId: session.user.id
        }, 'wardrobe');
        return null;
      }

      const createdItemId = data.id;
      const styleAttributesForCategorization = data.style_attributes
        && typeof data.style_attributes === 'object'
        && !Array.isArray(data.style_attributes)
          ? data.style_attributes as Record<string, any>
          : fashionItemData.style_attributes;

      logger.info('Fashion item created successfully', { itemId: createdItemId }, 'wardrobe');

      // Background: categorize + gender + possibly rename from vision analysis.
      // Search saves previously hardcoded gender_target 'unknown' and never
      // ran categorization — this is why the stylist mixed genders. Fire and
      // forget so the save itself stays fast.
      // A catalog product that names its category and department needs no AI guess.
      const catalogKnowsItem = Boolean(catalogCategory && catalogGender);
      if (createdItemId && imageUrl && !catalogKnowsItem) {
        itemCategorizationService.categorizeAndUpdateFashionItem(
          createdItemId,
          imageUrl,
          {
            existingStyleAttributes: styleAttributesForCategorization,
            // Judge junkiness on the RAW source title — cleaning strips the very
            // signals (pipes, category lists) the junk detector looks for.
            renameIfJunk: { currentName: item.title },
          }
        ).catch(categorizationError => {
          logger.warn('Background categorization failed', {
            itemId: createdItemId,
            error: categorizationError instanceof Error ? categorizationError.message : categorizationError
          }, 'wardrobe');
        });
      }

      return createdItemId;
      
    } catch (error) {
      logger.error('Error creating fashion item', error, 'wardrobe');
      return null;
    }
  }

  async generateFlatLayPreview(
    originalImageUrl: string | null,
    options?: { itemKind?: 'piece' | 'outfit_set'; members?: string[] },
  ): Promise<FlatLayConversionResult> {
    if (!originalImageUrl) {
      return {
        status: 'failed',
        error: 'No image URL available for flat lay conversion',
      };
    }

    try {
      logger.info('Generating flat lay preview before wardrobe save', { originalImageUrl }, 'wardrobe');
      const asset = await garmentPreparationService.prepare({
        sourceImageUrl: originalImageUrl,
        sourceTitle: 'Fashion Item',
        sourceType: 'user_upload',
        composition: options?.itemKind === 'outfit_set' ? 'detected_set' : 'single_piece',
        label: options?.itemKind === 'outfit_set' ? 'Outfit Set' : 'Fashion Item',
        members: options?.members,
      });
      return {
        status: 'completed',
        flatLayUrl: asset.flatLayUrl,
        metadata: asset.metadata as Record<string, any> | null,
      };
    } catch (error) {
      logger.warn('Error generating flat lay preview', {
        originalImageUrl,
        error: error instanceof Error ? error.message : String(error)
      }, 'wardrobe');
      return {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Flat lay preview generation failed',
      };
    }
  }
  
  /**
   * Trigger flat lay conversion for a fashion item when the user attempts try-on
   */
  async requestFlatLayConversionIfNeeded(
    fashionItemId: string,
    originalImageUrl: string | null,
    options?: { force?: boolean; itemKind?: 'piece' | 'outfit_set'; members?: string[] }
  ): Promise<{ status: 'processing' | 'completed' | 'failed'; flatLayUrl?: string | null }> {
    try {
      pipelineLog('Flat lay conversion started', {
        fashionItemId,
        originalImageUrl: originalImageUrl?.substring(0, 100),
        timestamp: new Date().toISOString(),
        force: options?.force === true
      });
      logger.info('Triggering flat lay conversion', { fashionItemId, originalImageUrl }, 'wardrobe');

      // Skip conversion only if a generated flat lay already exists or is still processing.
      const { data: fashionItem, error: fashionItemError } = await supabase
        .from('fashion_items')
        .select('flat_lay_url, flat_lay_processing_status, flat_lay_metadata')
        .eq('id', fashionItemId)
        .single();

      if (fashionItemError) {
        logger.warn('Unable to fetch fashion item before flat lay conversion', {
          fashionItemId,
          error: fashionItemError.message
        }, 'wardrobe');
      }

      if (fashionItem && !options?.force) {
        const flatLayMetadata = (fashionItem.flat_lay_metadata || {}) as Record<string, any>;
        const reusedOriginalImage = flatLayMetadata.skipped_conversion === true
          || (originalImageUrl != null && fashionItem.flat_lay_url === originalImageUrl);

        if (fashionItem.flat_lay_processing_status === 'completed' && fashionItem.flat_lay_url && !reusedOriginalImage) {
          pipelineLog('Flat lay already completed, skipping conversion', {
            fashionItemId,
            flatLayUrl: fashionItem.flat_lay_url
          });
          logger.info('Skipping flat lay conversion - already completed', {
            fashionItemId,
            flatLayUrl: fashionItem.flat_lay_url
          }, 'wardrobe');
          return { status: 'completed', flatLayUrl: fashionItem.flat_lay_url };
        }

        if (fashionItem.flat_lay_processing_status === 'processing') {
          pipelineLog('Flat lay already processing, skipping conversion', { fashionItemId });
          logger.info('Skipping flat lay conversion - already processing', { fashionItemId }, 'wardrobe');
          return { status: 'processing', flatLayUrl: fashionItem.flat_lay_url };
        }

        if (fashionItem.flat_lay_processing_status === 'completed' && fashionItem.flat_lay_url && reusedOriginalImage) {
          pipelineLog('Existing flat lay points to original image, regenerating', {
            fashionItemId,
            flatLayUrl: fashionItem.flat_lay_url,
          });
        }
      }

      if (options?.force) {
        pipelineLog('Force flag enabled, bypassing all checks and forcing flat lay conversion', { fashionItemId });
      }

      // Capture the active session before invoking the Edge Function
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      pipelineLog('Active session before flat lay invoke', {
        userId: currentSession?.user?.id,
        hasAccessToken: !!currentSession?.access_token,
        expiresAt: currentSession?.expires_at,
      });

      try {
        const asset = await garmentPreparationService.prepare({
          fashionItemId,
          sourceImageUrl: originalImageUrl as string,
          sourceTitle: 'Wardrobe Item',
          sourceType: 'user_upload',
          composition: options?.itemKind === 'outfit_set' ? 'detected_set' : 'single_piece',
          label: options?.itemKind === 'outfit_set' ? 'Outfit Set' : 'Wardrobe Item',
          members: options?.members,
        });
        return { status: 'completed', flatLayUrl: asset.flatLayUrl };
      } catch (error) {
        pipelineLog('Flat lay conversion invoke failed', {
          fashionItemId,
          error: error instanceof Error ? error.message : String(error),
        });
        return { status: 'failed' };
      }

      // Fallback: fetch latest record to capture newly stored flat lay URL
    } catch (error) {
      // Log error but don't throw - flat lay conversion shouldn't block wardrobe saving
      logger.warn('Error triggering flat lay conversion', {
        fashionItemId,
        originalImageUrl,
        error: error instanceof Error ? error.message : String(error)
      }, 'wardrobe');
      return { status: 'failed' };
    }
  }

  /**
   * Add item to user favorites (wardrobe collection)
   */
  private async addToUserFavorites(userId: string, fashionItemId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('user_favorites')
        .insert({
          user_id: userId,
          item_id: fashionItemId,
          collection_name: 'wardrobe',
          notes: 'Added from search results'
        });
      
      if (error) {
        // If duplicate, that's okay
        if (error.code === '23505') {
          logger.info('Item already in wardrobe', { fashionItemId }, 'wardrobe');
          return true;
        }
        logger.error('Failed to add to user favorites', error, 'wardrobe');
        return false;
      }
      
      logger.info('Added to user favorites successfully', { fashionItemId }, 'wardrobe');
      return true;
      
    } catch (error) {
      logger.error('Error adding to user favorites', error, 'wardrobe');
      return false;
    }
  }
  
  /**
   * Check if item is already in wardrobe
   */
  async isItemInWardrobe(userId: string, searchItemId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase
        .from('fashion_items')
        .select(`
          id,
          user_favorites!inner(user_id, collection_name)
        `)
        .eq('user_favorites.user_id', userId)
        .eq('user_favorites.collection_name', 'wardrobe')
        .eq('style_attributes->>search_id', searchItemId);
      
      if (error) {
        logger.error('Error checking if item in wardrobe', error, 'wardrobe');
        return false;
      }
      
      return data && data.length > 0;
      
    } catch (error) {
      logger.error('Error checking wardrobe status', error, 'wardrobe');
      return false;
    }
  }
  
  /**
   * Test connection and authentication
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      const { session, error } = await this.ensureValidSession();
      if (error || !session) {
        return { success: false, message: `Authentication failed: ${error?.message}` };
      }

      // Test database connectivity
      const { data, error: dbError } = await supabase.from('fashion_items').select('id').limit(1);
      if (dbError) {
        return { success: false, message: `Database test failed: ${dbError.message}` };
      }

      return { success: true, message: `Connected successfully. User: ${session.user.id}` };
    } catch (error) {
      return { success: false, message: `Connection test failed: ${error.message}` };
    }
  }
  
  /**
   * Save search result item to wardrobe (main method)
   */
  async saveToWardrobe(item: SearchResultItem): Promise<{ success: boolean; message: string; itemId?: string }> {
    try {
      logger.info('Starting save to wardrobe process', { itemId: item.id, title: item.title }, 'wardrobe');
      
      // Test connection first
      const connectionTest = await this.testConnection();
      if (!connectionTest.success) {
        return { success: false, message: connectionTest.message };
      }
      
      logger.info('Connection test passed', { message: connectionTest.message }, 'wardrobe');
      
      // Check authentication
      const user = await getCurrentUser();
      if (!user) {
        return { success: false, message: 'User not authenticated' };
      }
      
      // Check if item already in wardrobe
      const alreadyInWardrobe = await this.isItemInWardrobe(user.id, item.id);
      if (alreadyInWardrobe) {
        return { success: false, message: 'Item already in wardrobe' };
      }
      
      // Validate image URL
      if (!item.image) {
        return { success: false, message: 'No image URL provided' };
      }
      
      // Try to upload image to storage
      let finalImageUrl = item.image; // Fallback to original URL
      const uploadedImageUrl = await this.uploadImageToStorage(item.image, item.id);
      
      if (uploadedImageUrl) {
        finalImageUrl = uploadedImageUrl;
        logger.info('Using uploaded Supabase image URL', { uploadedImageUrl }, 'wardrobe');
      } else {
        logger.info('Upload failed, using original image URL as fallback', { originalUrl: item.image }, 'wardrobe');
      }
      
      // Create fashion item in database
      const fashionItemId = await this.createFashionItem(item, finalImageUrl);
      if (!fashionItemId) {
        return { success: false, message: 'Failed to create fashion item' };
      }
      
      // Add to user favorites (wardrobe collection)
      const addedToFavorites = await this.addToUserFavorites(user.id, fashionItemId);
      if (!addedToFavorites) {
        // Clean up fashion item if favorites failed
        await supabase.from('fashion_items').delete().eq('id', fashionItemId);
        return { success: false, message: 'Failed to add to wardrobe collection' };
      }
      
      logger.info('Successfully saved item to wardrobe', {
        searchItemId: item.id,
        fashionItemId,
        imageUrl: finalImageUrl,
        uploadedToSupabase: !!uploadedImageUrl
      }, 'wardrobe');

      if (fashionItemId && finalImageUrl) {
        const savedOutfitSetDetection = detectOutfitSetFromText({
          name: item.title,
          description: `${item.title} from ${item.brand || 'search'}`,
        });
        this.requestFlatLayConversionIfNeeded(fashionItemId, finalImageUrl, {
          force: true,
          itemKind: savedOutfitSetDetection.isSet ? 'outfit_set' : 'piece',
        }).catch(error => {
          logger.warn('Flat lay conversion enqueue failed (search result)', {
            fashionItemId,
            error: error instanceof Error ? error.message : String(error)
          }, 'wardrobe');
        });
      }

      // Flat lay conversion deferred until user attempts virtual try-on

      const message = uploadedImageUrl
        ? 'Item saved to wardrobe with Supabase storage!'
        : 'Item saved to wardrobe successfully';

      return {
        success: true,
        message,
        itemId: fashionItemId
      };
      
    } catch (error) {
      logger.error('Error in saveToWardrobe', error, 'wardrobe');
      return { success: false, message: 'Failed to save item to wardrobe' };
    }
  }
  
  /**
   * Get wardrobe items for a user
   */
  async getWardrobeItems(userId: string): Promise<SavedWardrobeItem[]> {
    try {
      const queryWardrobe = (overrideColumns: string) => supabase
        .from('user_favorites')
        .select(`
          id,
          is_favorite,
          ${overrideColumns}
          fashion_items (
            id,
            name,
            description,
            gender_target,
            price,
            images,
            tags,
            flat_lay_url,
            flat_lay_processing_status,
            flat_lay_metadata,
            style_attributes,
            created_at,
            category_id,
            categories (
              name
            )
          )
        `)
        .eq('user_id', userId)
        .eq('collection_name', 'wardrobe')
        .order('created_at', { ascending: false });

      const baseOverrideColumns = 'category_override, name_override, brand_override,';
      let { data, error } = await queryWardrobe(`${baseOverrideColumns} attribute_overrides,`);
      // Until the attribute_overrides migration is applied, load the wardrobe
      // without personal tags instead of showing an empty wardrobe.
      if (error && /attribute_overrides/.test(error.message || '')) {
        ({ data, error } = await queryWardrobe(baseOverrideColumns));
      }

      if (error) {
        logger.error('Error getting wardrobe items', error, 'wardrobe');
        return [];
      }

      pipelineLog('Wardrobe query completed', { count: data?.length ?? 0 });

      const membershipRows = (data || []) as any[];
      const wardrobeItems: SavedWardrobeItem[] = membershipRows
        ?.filter(item => item.fashion_items)
        .map(item => {
          const fashionItem = item.fashion_items as any;
          // Extract brand from tags or style_attributes
          const brandTag = fashionItem.tags?.find((tag: string) => {
            const normalizedTag = normalizeBrandCandidate(tag);
            return Boolean(normalizedTag && !RESERVED_BRAND_TAGS.has(normalizedTag.toLowerCase()));
          });
          const brand = normalizeBrandCandidate(brandTag)
            || normalizeBrandCandidate(fashionItem.style_attributes?.brand)
            || extractBrandFromText(fashionItem.name || '', fashionItem.description || undefined)
            || null;
          const nameOverride = typeof item.name_override === 'string'
            ? item.name_override.trim()
            : '';
          const hasBrandOverride = typeof item.brand_override === 'string';
          const brandOverride = hasBrandOverride ? item.brand_override.trim() : null;

          // PRIORITY: Use category from database (category_id relationship) over JSONB field
          // This ensures manual category updates are properly reflected
          const dbCategoryName = fashionItem.categories?.name;
          const dbCategoryType = dbCategoryName ? dbCategoryName.toLowerCase() : null;

          const categorization = fashionItem.style_attributes?.categorization;
          const jsonbCategoryType = categorization?.categoryType || fashionItem.style_attributes?.categoryType || null;
          const aiAnalysis: VisionAnalysisResult | null = fashionItem.style_attributes?.ai_analysis || categorization?.analysis || null;

          // Prioritize database category over JSONB field
          const isExtractedSet = fashionItem.style_attributes?.extraction?.kind === 'set';
          const personalCategory = this.normalizeWardrobeCategoryType(item.category_override);
          const databaseCategory = this.normalizeWardrobeCategoryType(dbCategoryType);
          const jsonCategory = this.normalizeWardrobeCategoryType(jsonbCategoryType);
          const categoryType = personalCategory || (isExtractedSet ? 'outfit_set' : databaseCategory || jsonCategory);

          // Log category source for debugging
          if (categoryType) {
            const source = personalCategory ? 'personal override'
              : isExtractedSet ? 'extraction' : databaseCategory ? 'database' : 'JSONB';
            logger.debug('Wardrobe category resolved', { itemId: fashionItem.id, categoryType, source }, 'wardrobe');
          }

          const supabaseCategoryName = dbCategoryName || categorization?.supabaseCategoryName || null;
          const categorizationConfidence = typeof categorization?.confidence === 'number'
            ? categorization.confidence
            : (typeof aiAnalysis?.confidence === 'number' ? aiAnalysis.confidence : undefined);
          
          return {
            id: fashionItem.id,
            membership_id: item.id,
            is_favorite: item.is_favorite === true,
            name: nameOverride || fashionItem.name,
            image_url: fashionItem.images?.[0] || '',
            // Placeholders, scrape artifacts ("$ac") and shop boilerplate are not
            // product copy; null lets screens fall back to the photo analysis.
            description: usableProductDescription(fashionItem.description),
            image_urls: Array.isArray(fashionItem.images) ? fashionItem.images.filter((u: unknown): u is string => typeof u === 'string' && !!u) : [],
            flat_lay_url: fashionItem.flat_lay_url,
            flat_lay_processing_status: fashionItem.flat_lay_processing_status,
            safety_status: normalizeItemSafetyStatus(
              fashionItem.style_attributes?.safety?.status ||
                fashionItem.flat_lay_metadata?.safety?.status
            ),
            safety_reason:
              fashionItem.style_attributes?.safety?.reason ||
              fashionItem.flat_lay_metadata?.safety?.reason ||
              null,
            safety_metadata:
              fashionItem.style_attributes?.safety ||
              fashionItem.flat_lay_metadata?.safety ||
              null,
            safety_checked_at:
              fashionItem.style_attributes?.safety?.checkedAt ||
              fashionItem.flat_lay_metadata?.safety?.checkedAt ||
              null,
            price: fashionItem.price,
            brand: hasBrandOverride ? (brandOverride || '') : brand,
            name_override: nameOverride || null,
            brand_override: hasBrandOverride ? brandOverride : null,
            attribute_overrides: item.attribute_overrides && typeof item.attribute_overrides === 'object'
              ? item.attribute_overrides
              : null,
            original_url: fashionItem.style_attributes?.original_url,
            source_type: fashionItem.style_attributes?.source_type || 'search' as const,
            category_type: categoryType,
            category_override: this.normalizeWardrobeCategoryType(item.category_override) || null,
            gender_target: fashionItem.gender_target || 'unknown',
            supabase_category_name: supabaseCategoryName,
            categorization_confidence: categorizationConfidence,
            ai_analysis: aiAnalysis,
            style_attributes: fashionItem.style_attributes || null,
            created_at: fashionItem.created_at // Added for VirtualChangingRoom
          };
        }) || [];
      
      logger.info('Retrieved wardrobe items', { count: wardrobeItems.length }, 'wardrobe');
      return wardrobeItems;
      
    } catch (error) {
      logger.error('Error getting wardrobe items', error, 'wardrobe');
      return [];
    }
  }
  
  /**
   * Save user-uploaded item to wardrobe
   */
  async saveUserUploadedItem(
    item: UserUploadedItem,
    options?: { skipFlatLayTrigger?: boolean; skipCategorization?: boolean }
  ): Promise<{ success: boolean; message: string; itemId?: string }> {
    try {
      logger.info('Starting save user-uploaded item to wardrobe', { fileName: item.fileName }, 'wardrobe');

      // Test connection first
      const connectionTest = await this.testConnection();
      if (!connectionTest.success) {
        return { success: false, message: connectionTest.message };
      }

      // Check authentication
      const user = await getCurrentUser();
      if (!user) {
        return { success: false, message: 'User not authenticated' };
      }

      // Upload image to storage (or reuse existing reference)
      let uploadedImageUrl = item.uploadedImageUrl || null;
      if (!uploadedImageUrl) {
        uploadedImageUrl = await this.uploadLocalImageToStorage(item.imageUri, item.fileName, {
          width: item.width,
          height: item.height,
        });
      }

      if (!uploadedImageUrl) {
        return { success: false, message: 'Failed to upload image to storage' };
      }

      const displayCategory = item.analysis?.subCategory || item.analysis?.category || 'Fashion Item';
      const colorDescriptor = item.analysis?.colors?.primary
        ? `${item.analysis.colors.primary.charAt(0).toUpperCase()}${item.analysis.colors.primary.slice(1)} `
        : '';
      const generatedName = `${colorDescriptor}${displayCategory}`.trim();
      // A displayName that is a filename ("IMG_7243-…") must never become the
      // item name — prefer the vision-generated "Color Category" name instead.
      const displayNameUsable = item.displayName && !looksLikeJunkName(item.displayName);
      const itemName = (displayNameUsable && item.displayName) || (generatedName.length > 0
        ? generatedName
        : `My Fashion Item ${new Date().toLocaleDateString()}`);

      const description = item.description || (item.analysis?.description
        ? item.analysis.description
        : `User uploaded fashion item - ${itemName}`);

      const primaryBrand = item.analysis?.brandHints?.[0];

      let styleAttributes: Record<string, any> = {
        ...(item.styleAttributes || {}),
        source_type: 'user_upload',
        uploaded_at: new Date().toISOString(),
        original_filename: item.fileName,
        source_title: itemName,
        dimensions: item.width && item.height ? { width: item.width, height: item.height } : null,
      };
      if (item.styleAttributes?.source_type) {
        styleAttributes.source_type = item.styleAttributes.source_type;
      }

      if (item.analysis) {
        styleAttributes.ai_analysis = item.analysis;
        styleAttributes.categorization = {
          categoryType: item.analysis.category,
          subCategory: item.analysis.subCategory,
          confidence: item.analysis.confidence,
          colors: item.analysis.colors,
          analysis: item.analysis,
        };
        if (primaryBrand) {
          styleAttributes.brand = primaryBrand;
        }
      }

      if (item.keywords?.length) {
        styleAttributes.search_keywords = item.keywords;
      }

      if (item.brandHints?.length) {
        styleAttributes.brand_hints = item.brandHints;
      }

      if (uploadedImageUrl) {
        styleAttributes.original_image_url = uploadedImageUrl;
      }

      const uploadedSetDetection = detectOutfitSetFromText({
        name: itemName,
        description,
        category: item.analysis?.category,
        subCategory: item.analysis?.subCategory,
      });
      styleAttributes = this.buildOutfitSetStyleAttributes(styleAttributes, uploadedSetDetection);

      const flatLayPersistence = this.normalizeFlatLayForPersistence(item);
      const safetyPersistence = this.normalizeSafetyForPersistence(item);
      styleAttributes.safety = {
        status: safetyPersistence.safetyStatus,
        reason: safetyPersistence.safetyReason,
        checkedAt: safetyPersistence.safetyCheckedAt,
      };

      let categoryId: string | null = null;
      let genderTarget = normalizeItemTarget(item.analysis?.genderTarget);
      if (item.analysis) {
        const categorizationPayload = await itemCategorizationService.buildPayloadFromAnalysis(
          item.analysis,
          styleAttributes
        );

        styleAttributes = categorizationPayload.styleAttributes;
        categoryId = categorizationPayload.categoryId ?? null;
        genderTarget = categorizationPayload.genderTarget ?? genderTarget;

        if (primaryBrand && !styleAttributes.brand) {
          styleAttributes.brand = primaryBrand;
        }
      }

      const tags = new Set<string>(['user_upload', 'wardrobe']);
      item.analysis?.styles?.forEach(style => tags.add(style));
      item.brandHints?.forEach(hint => tags.add(hint));

      // Create fashion item in database
      const fashionItemData = {
        category_id: categoryId,
        name: itemName,
        description,
        price: null, // User uploads don't have price info
        original_price: null,
        currency: 'USD',
        images: [uploadedImageUrl],
        gender_target: genderTarget,
        flat_lay_url: flatLayPersistence.flatLayUrl,
        flat_lay_processing_status: flatLayPersistence.flatLayProcessingStatus,
        flat_lay_metadata: flatLayPersistence.flatLayMetadata,
        tags: Array.from(tags),
        style_attributes: styleAttributes,
        is_active: true
      };

      logger.info('Creating user-uploaded fashion item in database', {
        name: fashionItemData.name,
        userId: user.id,
        imageUrl: uploadedImageUrl
      }, 'wardrobe');

      const { data, error } = await supabase
        .from('fashion_items')
        .insert([fashionItemData])
        .select()
        .single();

      if (error) {
        logger.error('Failed to create user-uploaded fashion item', {
          error: error.message,
          code: error.code,
          details: error,
          data: fashionItemData
        }, 'wardrobe');
        return { success: false, message: 'Failed to create fashion item' };
      }

      if (!data) {
        logger.error('User-uploaded fashion item created but no data returned', {
          fashionItemData,
          userId: user.id
        }, 'wardrobe');
        return { success: false, message: 'Failed to create fashion item' };
      }

      if (!item.analysis && !options?.skipCategorization) {
        // Fallback for callers that still save without a precomputed Gemini analysis.
        try {
          await itemCategorizationService.categorizeAndUpdateFashionItem(
            data.id,
            uploadedImageUrl,
            {
              existingStyleAttributes: fashionItemData.style_attributes,
              renameIfJunk: { currentName: itemName },
            }
          );
        } catch (categorizationError) {
          logger.error('Failed to categorize user-uploaded item', {
            fashionItemId: data.id,
            error: categorizationError instanceof Error ? categorizationError.message : categorizationError
          }, 'wardrobe');
        }
      }

      // Add to user favorites (wardrobe collection)
      const addedToFavorites = await this.addToUserFavorites(user.id, data.id);
      if (!addedToFavorites) {
        // Clean up fashion item if favorites failed
        await supabase.from('fashion_items').delete().eq('id', data.id);
        return { success: false, message: 'Failed to add to wardrobe collection' };
      }

      logger.info('Successfully saved user-uploaded item to wardrobe', {
        fashionItemId: data.id,
        imageUrl: uploadedImageUrl,
        fileName: item.fileName
      }, 'wardrobe');

      // Backward-compatible fallback for callers that still save before flat lay conversion.
      if (!options?.skipFlatLayTrigger && !item.flatLayStatus && !item.flatLayUrl) {
        pipelineLog('About to trigger flat lay conversion after user upload', {
          fashionItemId: data.id,
          uploadedImagePreview: uploadedImageUrl?.substring(0, 80) + '...'
        });

        this.requestFlatLayConversionIfNeeded(data.id, uploadedImageUrl, {
          force: true,
          itemKind: styleAttributes.categoryType === 'outfit_set' ? 'outfit_set' : 'piece',
        })
          .then(result => {
            pipelineLog('Flat lay conversion promise resolved', {
              fashionItemId: data.id,
              status: result.status,
              hasFlatLayUrl: !!result.flatLayUrl
            });
          })
          .catch(error => {
            pipelineLog('Flat lay conversion enqueue failed', {
              fashionItemId: data.id,
              error: error instanceof Error ? error.message : String(error)
            });
            logger.warn('Flat lay conversion enqueue failed (post-save user upload)', {
              fashionItemId: data.id,
              error: error instanceof Error ? error.message : String(error)
            }, 'wardrobe');
          });
      }

      return {
        success: true,
        message: 'Item added to wardrobe successfully!',
        itemId: data.id
      };

    } catch (error) {
      logger.error('Error in saveUserUploadedItem', error, 'wardrobe');
      return { success: false, message: 'Failed to add item to wardrobe' };
    }
  }

  async saveDiscoverSelection(
    request: GarmentPreparationRequest,
  ): Promise<{ success: boolean; message: string; itemId?: string }> {
    const extraction = {
      source_look_url: request.sourceImageUrl,
      bbox: request.selection?.bbox ?? null,
      mode: request.selection?.mode ?? null,
      kind: request.composition === 'detected_set' ? 'set' : 'piece',
      composition: request.composition,
      label: request.label,
      detection_version: request.selection?.detectionVersion ?? null,
      members: request.members ?? null,
    };
    const result = await this.saveUserUploadedItem({
      imageUri: request.sourceImageUrl,
      fileName: `discover-${request.composition}-${Date.now()}.jpg`,
      uploadedImageUrl: request.sourceImageUrl,
      displayName: request.sourceTitle || request.label,
      description: request.sourceTitle || request.label,
      flatLayStatus: 'pending',
      flatLayMetadata: {
        original_image_url: request.sourceImageUrl,
        selection: request.selection ?? null,
        composition: request.composition,
      },
      styleAttributes: {
        source_type: 'discover_extraction',
        categoryType: request.composition === 'detected_set' ? 'outfit_set' : undefined,
        extraction,
      },
    }, { skipFlatLayTrigger: true, skipCategorization: true });

    if (result.success && result.itemId) {
      void garmentPreparationService.prepare({
        ...request,
        fashionItemId: result.itemId,
      }).catch((error) => {
        logger.warn('Discover selection preparation failed after wardrobe save', {
          fashionItemId: result.itemId,
          error: error instanceof Error ? error.message : String(error),
        }, 'wardrobe');
      });
    }
    return result;
  }

  async savePreparedGarment(
    asset: PreparedGarmentAsset,
    request: GarmentPreparationRequest,
  ): Promise<{ success: boolean; message: string; itemId?: string }> {
    return this.saveUserUploadedItem({
      imageUri: asset.selectedCropUrl || asset.originalImageUrl,
      fileName: `prepared-${request.composition}-${Date.now()}.jpg`,
      uploadedImageUrl: asset.selectedCropUrl || asset.originalImageUrl,
      displayName: request.sourceTitle || request.label,
      description: request.sourceTitle || request.label,
      flatLayUrl: asset.flatLayUrl,
      flatLayStatus: 'completed',
      flatLayMetadata: {
        ...(asset.metadata || {}),
        original_image_url: asset.originalImageUrl,
        selected_crop_url: asset.selectedCropUrl ?? null,
        selection: request.selection ?? null,
        composition: request.composition,
      },
      styleAttributes: {
        source_type: request.sourceType === 'discover' ? 'discover_extraction' : request.sourceType,
        categoryType: request.composition === 'detected_set' ? 'outfit_set' : undefined,
        extraction: request.selection
          ? {
              source_look_url: request.sourceImageUrl,
              crop_url: asset.selectedCropUrl ?? null,
              bbox: request.selection.bbox,
              mode: request.selection.mode,
              composition: request.composition,
              label: request.label,
              members: request.members ?? null,
            }
          : null,
      },
    }, { skipFlatLayTrigger: true, skipCategorization: true });
  }

  async categorizeSavedWardrobeItem(
    fashionItemId: string,
    imageUrl: string,
    currentName = 'Fashion Item',
  ): Promise<VisionAnalysisResult | null> {
    const result = await itemCategorizationService.categorizeAndUpdateFashionItem(fashionItemId, imageUrl, {
      renameIfJunk: { currentName },
    });
    return result.analysis ?? null;
  }

  async retryWardrobePreparation(item: SavedWardrobeItem): Promise<void> {
    const extraction = item.style_attributes?.extraction;
    const sourceImageUrl = extraction?.source_look_url || item.image_url;
    const composition = extraction?.composition
      || (extraction?.kind === 'set' ? 'detected_set' : 'single_piece');
    await garmentPreparationService.prepare({
      fashionItemId: item.id,
      sourceImageUrl,
      sourceTitle: item.name,
      sourceType: item.source_type === 'discover_extraction' ? 'discover' : item.source_type,
      composition,
      label: extraction?.label || item.name,
      members: extraction?.members || undefined,
      selection: extraction?.bbox
        ? {
            mode: extraction.mode || 'hotspot',
            bbox: extraction.bbox,
            detectionVersion: extraction.detection_version || undefined,
          }
        : undefined,
    });
  }

  /**
   * Remove item from wardrobe
   */
  async removeFromWardrobe(userId: string, fashionItemId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('user_favorites')
        .delete()
        .eq('user_id', userId)
        .eq('item_id', fashionItemId)
        .eq('collection_name', 'wardrobe');
      
      if (error) {
        logger.error('Error removing from wardrobe', error, 'wardrobe');
        return false;
      }
      
      logger.info('Removed item from wardrobe', { fashionItemId }, 'wardrobe');
      return true;
      
    } catch (error) {
      logger.error('Error removing from wardrobe', error, 'wardrobe');
      return false;
    }
  }
}

export const searchItemToWardrobeService = new SearchItemToWardrobeService();
export { SearchItemToWardrobeService, type SearchResultItem, type SavedWardrobeItem, type UserUploadedItem };
