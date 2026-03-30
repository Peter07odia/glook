import { supabase } from '../lib/supabase';
import { getCurrentUser } from '../lib/supabase';
import { logger } from '../lib/logger';
import { itemCategorizationService } from './itemCategorizationService';
import { VisionAnalysisResult } from '../types/vision';
import { normalizeItemTarget } from '../lib/personalization';

const pipelineLogsEnabled = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true'
  || process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';

const pipelineLog = (...args: any[]) => {
  if (pipelineLogsEnabled) {
    console.log('[WardrobePipeline]', ...args);
  }
};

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
}

interface SavedWardrobeItem {
  id: string;
  name: string;
  image_url: string;
  flat_lay_url?: string;
  flat_lay_processing_status?: 'pending' | 'processing' | 'completed' | 'failed';
  price?: number;
  brand?: string;
  original_url?: string;
  source_type: 'search' | 'user_upload';
  category_type?: 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories';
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
}

interface FlatLayConversionResult {
  status: 'processing' | 'completed' | 'failed';
  flatLayUrl?: string | null;
  error?: string | null;
  metadata?: Record<string, any> | null;
}

class SearchItemToWardrobeService {
  private normalizeWardrobeCategoryType(rawCategory: string | null | undefined): SavedWardrobeItem['category_type'] | undefined {
    if (!rawCategory) {
      return undefined;
    }

    const normalized = rawCategory.toLowerCase().trim();

    if (['tops', 'top', 'shirt', 'blouse', 'sweater', 'hoodie'].includes(normalized)) {
      return 'tops';
    }

    if (['bottoms', 'bottom', 'pants', 'pant', 'jeans', 'shorts', 'skirt', 'trousers', 'leggings'].includes(normalized)) {
      return 'bottoms';
    }

    if (['outerwear', 'jacket', 'coat', 'blazer', 'cardigan'].includes(normalized)) {
      return 'outerwear';
    }

    if (['dresses', 'dress', 'gown'].includes(normalized)) {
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
  async uploadLocalImageToStorage(imageUri: string, fileName: string): Promise<string | null> {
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

      // Read the local file
      const response = await fetch(imageUri);
      if (!response.ok) {
        throw new Error(`Failed to read local image: ${response.status}`);
      }

      // Convert to Uint8Array for React Native compatibility
      const arrayBuffer = await response.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);

      // Generate unique filename for user uploads with user folder structure
      const fileExtension = fileName.split('.').pop()?.toLowerCase() || 'jpg';
      const uniqueFileName = `${session.user.id}/user-item-${Date.now()}.${fileExtension}`;

      logger.info('Uploading user image to Supabase storage', {
        fileName: uniqueFileName,
        size: uint8Array.length,
        sessionId: session.user.id
      }, 'wardrobe');

      // Upload to user-wardrobe-items bucket
      const { data, error } = await supabase.storage
        .from('user-wardrobe-items')
        .upload(uniqueFileName, uint8Array, {
          contentType: 'image/jpeg',
          cacheControl: '3600',
          upsert: false
        });

      if (error) {
        logger.error('Failed to upload user image to storage', {
          error: error.message,
          statusCode: (error as any).statusCode,
          details: error
        }, 'wardrobe');
        return null;
      }

      logger.info('Upload successful', { data }, 'wardrobe');

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('user-wardrobe-items')
        .getPublicUrl(uniqueFileName);

      logger.info('User image uploaded successfully', { fileName: uniqueFileName, publicUrl: publicUrlData.publicUrl }, 'wardrobe');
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

      const fashionItemData = {
        name: item.title,
        description: `${item.title} from ${item.brand || 'search'}`,
        price: this.parsePrice(item.price),
        original_price: this.parsePrice(item.originalPrice),
        currency: 'USD',
        images: [imageUrl], // Store as JSONB array with single image
        gender_target: 'unknown' as const,
        tags: ['search', item.source, item.brand].filter(Boolean),
        style_attributes: {
          source: item.source,
          original_url: item.url,
          search_id: item.id,
          added_to_wardrobe_at: new Date().toISOString()
        },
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
      
      // Handle case where insert succeeded but data is null (RLS or permissions issue)
      let createdItemId: string | null = null;
      let styleAttributesForCategorization = fashionItemData.style_attributes;

      if (!data) {
        logger.error('Fashion item created but no data returned - possible RLS issue', { 
          fashionItemData,
          userId: session.user.id
        }, 'wardrobe');
        
        // Try to find the item we just created by style_attributes search_id
        try {
          const { data: foundItem } = await supabase
            .from('fashion_items')
            .select('id')
            .eq('style_attributes->search_id', fashionItemData.style_attributes.search_id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();
          
          if (foundItem) {
            logger.info('Found created fashion item by search_id', { itemId: foundItem.id }, 'wardrobe');
            createdItemId = foundItem.id;
          }
        } catch (findError) {
          logger.error('Failed to find created fashion item', findError, 'wardrobe');
        }
      } else {
        createdItemId = data.id;
        styleAttributesForCategorization = data.style_attributes || fashionItemData.style_attributes;
      }
      
      if (!createdItemId) {
        return null;
      }

      logger.info('Fashion item created successfully', { itemId: createdItemId }, 'wardrobe');

      // Enrich with AI categorization (best-effort)
      try {
        await itemCategorizationService.categorizeAndUpdateFashionItem(
          createdItemId,
          imageUrl,
          {
            existingStyleAttributes: styleAttributesForCategorization
          }
        );
      } catch (categorizationError) {
        logger.error('Failed to categorize fashion item', {
          itemId: createdItemId,
          error: categorizationError instanceof Error ? categorizationError.message : categorizationError
        }, 'wardrobe');
      }

      return createdItemId;
      
    } catch (error) {
      logger.error('Error creating fashion item', error, 'wardrobe');
      return null;
    }
  }

  private async invokeFlatLayEdgeFunction(requestData: Record<string, any>): Promise<FlatLayConversionResult> {
    pipelineLog('Invoking Edge Function item-flat-lay-conversion', {
      fashionItemId: requestData.fashionItemId,
      originalImageUrl: requestData.originalImageUrl?.substring(0, 80) + '...',
      requestData
    });

    const { data: invokeData, error: invokeError } = await supabase.functions.invoke('item-flat-lay-conversion', {
      body: requestData,
      headers: {
        'x-col-flat-lay-debug': 'true',
      },
    });

    pipelineLog('Edge Function response received', {
      fashionItemId: requestData.fashionItemId,
      hasError: !!invokeError,
      errorMessage: invokeError?.message,
      errorName: invokeError?.name,
      errorContext: invokeError?.context ? {
        status: invokeError.context.status,
        statusText: invokeError.context.statusText,
        ok: invokeError.context.ok
      } : null,
      hasData: !!invokeData,
      dataSuccess: invokeData?.success,
      dataError: invokeData?.error,
      flatLaySuccess: invokeData?.flatLay?.success,
      flatLayResults: invokeData?.flatLay?.results,
      fullData: invokeData
    });

    if (invokeError?.context) {
      try {
        const errorBody = await invokeError.context.text();
        pipelineLog('Edge Function HTTP error body', errorBody);
      } catch {
        pipelineLog('Could not read error response body');
      }
    }

    if (invokeError) {
      logger.warn('Flat lay conversion invoke failed', {
        fashionItemId: requestData.fashionItemId,
        error: invokeError.message,
      }, 'wardrobe');
      return {
        status: 'failed',
        error: invokeError.message,
      };
    }

    const flatLaySuccess = invokeData?.flatLay?.success ?? invokeData?.success;
    if (flatLaySuccess === false) {
      const errorMessage = invokeData?.error || invokeData?.flatLay?.error || 'Flat lay conversion failed';
      logger.warn('Flat lay conversion responded with failure', {
        fashionItemId: requestData.fashionItemId,
        error: errorMessage,
        debugLog: invokeData?.debugLog,
      }, 'wardrobe');
      return {
        status: 'failed',
        error: errorMessage,
        metadata: invokeData?.flatLay?.metadata || invokeData?.metadata || null,
      };
    }

    const responseFlatLayUrl: string | undefined =
      invokeData?.flatLay?.results?.flatLayUrl ||
      invokeData?.results?.flatLayUrl;

    return {
      status: responseFlatLayUrl ? 'completed' : 'processing',
      flatLayUrl: responseFlatLayUrl,
      metadata: invokeData?.flatLay?.metadata || invokeData?.metadata || null,
    };
  }

  async generateFlatLayPreview(originalImageUrl: string | null): Promise<FlatLayConversionResult> {
    if (!originalImageUrl) {
      return {
        status: 'failed',
        error: 'No image URL available for flat lay conversion',
      };
    }

    try {
      logger.info('Generating flat lay preview before wardrobe save', { originalImageUrl }, 'wardrobe');
      return await this.invokeFlatLayEdgeFunction({ originalImageUrl });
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
    options?: { force?: boolean }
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

      const requestData = {
        fashionItemId,
        originalImageUrl: originalImageUrl ?? undefined,
        force: options?.force === true,
      };

      // Capture the active session before invoking the Edge Function
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      pipelineLog('Active session before flat lay invoke', {
        userId: currentSession?.user?.id,
        hasAccessToken: !!currentSession?.access_token,
        expiresAt: currentSession?.expires_at,
      });

      const invokeResult = await this.invokeFlatLayEdgeFunction(requestData);
      if (invokeResult.status === 'completed') {
        return { status: 'completed', flatLayUrl: invokeResult.flatLayUrl };
      }

      if (invokeResult.status === 'failed') {
        pipelineLog('Flat lay conversion invoke failed', {
          fashionItemId,
          error: invokeResult.error,
        });
        return { status: 'failed' };
      }

      // Fallback: fetch latest record to capture newly stored flat lay URL
      const { data: refreshedItem } = await supabase
        .from('fashion_items')
        .select('flat_lay_url, flat_lay_processing_status')
        .eq('id', fashionItemId)
        .single();

      return {
        status: refreshedItem?.flat_lay_processing_status === 'completed' ? 'completed' : 'processing',
        flatLayUrl: refreshedItem?.flat_lay_url
      };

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
        this.requestFlatLayConversionIfNeeded(fashionItemId, finalImageUrl, { force: true }).catch(error => {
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
      const { data, error } = await supabase
        .from('user_favorites')
        .select(`
          id,
          fashion_items (
            id,
            name,
            price,
            images,
            flat_lay_url,
            flat_lay_processing_status,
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
      
      if (error) {
        logger.error('Error getting wardrobe items', error, 'wardrobe');
        return [];
      }

      // Debug: Log raw database response
      pipelineLog('Raw database response snapshot', data?.slice(0, 2));

      const wardrobeItems: SavedWardrobeItem[] = data
        ?.filter(item => item.fashion_items)
        .map(item => {
          const fashionItem = item.fashion_items as any;
          // Extract brand from tags or style_attributes
          const brand = fashionItem.tags?.find((tag: string) => 
            tag && !['search', 'web', 'database'].includes(tag)
          ) || fashionItem.style_attributes?.brand || null;

          // PRIORITY: Use category from database (category_id relationship) over JSONB field
          // This ensures manual category updates are properly reflected
          const dbCategoryName = fashionItem.categories?.name;
          const dbCategoryType = dbCategoryName ? dbCategoryName.toLowerCase() : null;

          const categorization = fashionItem.style_attributes?.categorization;
          const jsonbCategoryType = categorization?.categoryType || fashionItem.style_attributes?.categoryType || null;
          const aiAnalysis: VisionAnalysisResult | null = fashionItem.style_attributes?.ai_analysis || categorization?.analysis || null;

          // Prioritize database category over JSONB field
          const rawCategoryType = dbCategoryType || jsonbCategoryType;
          const categoryType = this.normalizeWardrobeCategoryType(rawCategoryType);

          // Log category source for debugging
          if (categoryType) {
            const source = dbCategoryType ? 'database' : 'JSONB';
            logger.info(`Item "${fashionItem.name}" category: ${categoryType} (source: ${source})`, {}, 'wardrobe');
          }

          const supabaseCategoryName = dbCategoryName || categorization?.supabaseCategoryName || null;
          const categorizationConfidence = typeof categorization?.confidence === 'number'
            ? categorization.confidence
            : (typeof aiAnalysis?.confidence === 'number' ? aiAnalysis.confidence : undefined);
          
          return {
            id: fashionItem.id,
            name: fashionItem.name,
            image_url: fashionItem.images?.[0] || '',
            flat_lay_url: fashionItem.flat_lay_url,
            flat_lay_processing_status: fashionItem.flat_lay_processing_status,
            price: fashionItem.price,
            brand: brand,
            original_url: fashionItem.style_attributes?.original_url,
            source_type: fashionItem.style_attributes?.source_type || 'search' as const,
            category_type: categoryType,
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
    options?: { skipFlatLayTrigger?: boolean }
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
        uploadedImageUrl = await this.uploadLocalImageToStorage(item.imageUri, item.fileName);
      }

      if (!uploadedImageUrl) {
        return { success: false, message: 'Failed to upload image to storage' };
      }

      const displayCategory = item.analysis?.subCategory || item.analysis?.category || 'Fashion Item';
      const colorDescriptor = item.analysis?.colors?.primary
        ? `${item.analysis.colors.primary.charAt(0).toUpperCase()}${item.analysis.colors.primary.slice(1)} `
        : '';
      const generatedName = `${colorDescriptor}${displayCategory}`.trim();
      const itemName = generatedName.length > 0
        ? generatedName
        : `My Fashion Item ${new Date().toLocaleDateString()}`;

      const description = item.analysis?.description
        ? item.analysis.description
        : `User uploaded fashion item - ${itemName}`;

      const primaryBrand = item.analysis?.brandHints?.[0];

      let styleAttributes: Record<string, any> = {
        source_type: 'user_upload',
        uploaded_at: new Date().toISOString(),
        original_filename: item.fileName,
        dimensions: item.width && item.height ? { width: item.width, height: item.height } : null,
      };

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

      const flatLayPersistence = this.normalizeFlatLayForPersistence(item);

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

      if (!item.analysis) {
        // Fallback for callers that still save without a precomputed Gemini analysis.
        try {
          await itemCategorizationService.categorizeAndUpdateFashionItem(
            data.id,
            uploadedImageUrl,
            {
              existingStyleAttributes: fashionItemData.style_attributes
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

        this.requestFlatLayConversionIfNeeded(data.id, uploadedImageUrl, { force: true })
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
