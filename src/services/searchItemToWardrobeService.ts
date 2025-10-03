import { supabase } from '../lib/supabase';
import { getCurrentUser } from '../lib/supabase';
import { logger } from '../lib/logger';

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
}

interface UserUploadedItem {
  imageUri: string;
  fileName: string;
  width?: number;
  height?: number;
}

class SearchItemToWardrobeService {
  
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
   */
  private async uploadLocalImageToStorage(imageUri: string, fileName: string): Promise<string | null> {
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
            return foundItem.id;
          }
        } catch (findError) {
          logger.error('Failed to find created fashion item', findError, 'wardrobe');
        }
        
        return null;
      }
      
      logger.info('Fashion item created successfully', { itemId: data.id }, 'wardrobe');
      return data.id;
      
    } catch (error) {
      logger.error('Error creating fashion item', error, 'wardrobe');
      return null;
    }
  }
  
  /**
   * Trigger flat lay conversion for fashion item
   */
  private async triggerFlatLayConversion(fashionItemId: string, originalImageUrl: string): Promise<void> {
    try {
      logger.info('Triggering flat lay conversion', { fashionItemId, originalImageUrl }, 'wardrobe');

      // Get current user for authentication
      const user = await getCurrentUser();

      // Prepare request for flat lay conversion Edge Function
      const requestData = {
        fashionItemId: fashionItemId,
        originalImageUrl: originalImageUrl,
        userId: user?.id || undefined // Optional for anonymous requests
      };

      // Call flat lay conversion Edge Function
      const response = await fetch(`${supabase.supabaseUrl}/functions/v1/item-flat-lay-conversion`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${supabase.supabaseKey}`,
          'apikey': supabase.supabaseKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestData)
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.warn('Flat lay conversion failed', {
          fashionItemId,
          status: response.status,
          error: errorText
        }, 'wardrobe');
        return; // Don't throw - flat lay conversion is optional
      }

      const result = await response.json();
      logger.info('Flat lay conversion initiated successfully', {
        fashionItemId,
        success: result.success,
        executionId: result.executionId
      }, 'wardrobe');

    } catch (error) {
      // Log error but don't throw - flat lay conversion shouldn't block wardrobe saving
      logger.warn('Error triggering flat lay conversion', {
        fashionItemId,
        originalImageUrl,
        error: error.message
      }, 'wardrobe');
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

      // Trigger flat lay conversion (non-blocking)
      this.triggerFlatLayConversion(fashionItemId, finalImageUrl);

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
            created_at
          )
        `)
        .eq('user_id', userId)
        .eq('collection_name', 'wardrobe')
        .order('created_at', { ascending: false });
      
      if (error) {
        logger.error('Error getting wardrobe items', error, 'wardrobe');
        return [];
      }
      
      const wardrobeItems: SavedWardrobeItem[] = data
        ?.filter(item => item.fashion_items)
        .map(item => {
          const fashionItem = item.fashion_items as any;
          // Extract brand from tags or style_attributes
          const brand = fashionItem.tags?.find((tag: string) => 
            tag && !['search', 'web', 'database'].includes(tag)
          ) || fashionItem.style_attributes?.brand || null;
          
          return {
            id: fashionItem.id,
            name: fashionItem.name,
            image_url: fashionItem.images?.[0] || '',
            flat_lay_url: fashionItem.flat_lay_url,
            flat_lay_processing_status: fashionItem.flat_lay_processing_status,
            price: fashionItem.price,
            brand: brand,
            original_url: fashionItem.style_attributes?.original_url,
            source_type: fashionItem.style_attributes?.source_type || 'search' as const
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
  async saveUserUploadedItem(item: UserUploadedItem): Promise<{ success: boolean; message: string; itemId?: string }> {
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

      // Upload image to storage
      const uploadedImageUrl = await this.uploadLocalImageToStorage(item.imageUri, item.fileName);
      if (!uploadedImageUrl) {
        return { success: false, message: 'Failed to upload image to storage' };
      }

      // Generate item name based on timestamp
      const itemName = `My Fashion Item ${new Date().toLocaleDateString()}`;

      // Create fashion item in database
      const fashionItemData = {
        name: itemName,
        description: `User uploaded fashion item - ${itemName}`,
        price: null, // User uploads don't have price info
        original_price: null,
        currency: 'USD',
        images: [uploadedImageUrl],
        tags: ['user_upload', 'wardrobe'],
        style_attributes: {
          source_type: 'user_upload',
          uploaded_at: new Date().toISOString(),
          original_filename: item.fileName,
          dimensions: item.width && item.height ? { width: item.width, height: item.height } : null
        },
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

      // Trigger flat lay conversion (non-blocking)
      this.triggerFlatLayConversion(data.id, uploadedImageUrl);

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