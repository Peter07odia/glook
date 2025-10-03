import { supabase } from '../lib/supabase';
import { getCurrentUser } from '../lib/supabase';
import { LocalVirtualTryOnService, LocalVideoService } from './ai';
import { AIServiceConfig } from './ai/base';

// Types for virtual try-on service
export interface AvatarCreationRequest {
  userPhotoBase64: string;
  avatarType?: 'custom' | 'generic';
}

export interface AvatarCreationResponse {
  success: boolean;
  message: string;
  avatarId?: string;
  avatarUrl?: string;
  executionId?: string;
  error?: string;
}

export interface ClothingItem {
  id: string;
  image: string;
  name: string;
  category: string;
  categoryType?: 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories';
  priority?: number; // For ordering when multiple items are tried on
}

export interface VirtualTryOnRequest {
  avatarId: string;
  clothingItems: ClothingItem[];
  clothingItemData?: any;
  tryOnMode?: 'single' | 'outfit'; // single item or complete outfit
}

export interface VirtualTryOnResponse {
  success: boolean;
  message: string;
  tryonResultId?: string;
  executionId?: string;
  n8nExecutionId?: string;
  estimatedWaitTime?: string;
  error?: string;
}

export interface TryOnResult {
  id: string;
  user_id: string;
  avatar_id?: string;
  clothing_item_id?: string;
  clothing_item_data?: any;
  result_video_url?: string;
  result_image_url?: string;
  processing_time_seconds?: number;
  kling_task_id?: string;
  n8n_execution_id?: string;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
  error_message?: string;
  user_rating?: number;
  is_saved?: boolean;
  shared_publicly?: boolean;
  video_generation_status?: string;
  video_requested_at?: string;
  video_generation_error?: string;
  processing_metadata?: any;
  quality_score?: number;
  fal_task_id?: string;
  model_metadata?: any;
  created_at: string;
  updated_at: string;
}

export interface UserAvatar {
  id: string;
  user_id: string;
  avatar_url: string;
  avatar_type: 'generic' | 'custom' | 'ai_generated';
  is_primary: boolean;
  processing_status: 'processing' | 'completed' | 'failed';
  created_at: string;
}

class VirtualTryOnService {
  private localTryOnService: LocalVirtualTryOnService;
  private localVideoService: LocalVideoService;

  constructor() {
    this.localTryOnService = new LocalVirtualTryOnService();
    this.localVideoService = new LocalVideoService();
  }
  
  /**
   * Create a user avatar - uses direct Edge Function or local AI based on feature flag
   */
  async createAvatar(request: AvatarCreationRequest): Promise<AvatarCreationResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Check if local processing is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_AVATAR_CREATION) {
        console.log('🎯 Using local avatar creation processing');
        return this.startLocalAvatarCreation(request, user);
      }

      console.log('🌐 Using Supabase Edge Function avatar creation processing');
      return this.startEdgeFunctionAvatarCreation(request, user);
    } catch (error) {
      console.error('Avatar creation failed:', error);
      return {
        success: false,
        message: 'Failed to create avatar',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Create avatar using Supabase Edge Function (direct fal.ai integration)
   */
  private async startEdgeFunctionAvatarCreation(request: AvatarCreationRequest, user: any): Promise<AvatarCreationResponse> {
    try {
      console.log('🎨 Starting avatar creation via Edge Function');

      const response = await supabase.functions.invoke('avatar-creation-direct', {
        body: {
          userId: user.id,
          imageData: request.userPhotoBase64,
          processingSettings: {
            qualityLevel: request.qualityLevel || 'high',
            outputFormat: 'png'
          }
        }
      });

      if (response.error) {
        throw new Error(`Edge Function error: ${response.error.message}`);
      }

      const data = response.data;

      if (!data.success) {
        throw new Error(data.error || 'Avatar creation failed');
      }

      console.log('✅ Avatar creation completed via Edge Function:', data.avatarId);

      return {
        success: true,
        message: 'Avatar created successfully',
        avatarId: data.avatarId,
        avatarUrl: data.results.avatarUrl,
        backgroundRemovedUrl: data.results.avatarUrl, // Same for single-step processing
        processingTime: data.results.processingTime || 0,
        executionId: data.executionId
      };

    } catch (error) {
      console.error('❌ Edge Function avatar creation failed:', error);
      throw error;
    }
  }

  /**
   * Create avatar using local AI processing (if enabled)
   */
  private async startLocalAvatarCreation(request: AvatarCreationRequest, user: any): Promise<AvatarCreationResponse> {
    try {
      // This would use LocalAvatarService if feature flag is enabled
      // For now, we'll redirect to Edge Function as the primary method
      console.log('🔄 Local avatar creation requested but redirecting to Edge Function');
      return this.startEdgeFunctionAvatarCreation(request, user);
    } catch (error) {
      console.error('❌ Local avatar creation failed:', error);
      throw error;
    }
  }

  /**
   * Categorize clothing items by type
   */
  private categorizeClothingItems(items: ClothingItem[]): {
    tops: ClothingItem[];
    bottoms: ClothingItem[];
    outerwear: ClothingItem[];
    dresses: ClothingItem[];
    footwear: ClothingItem[];
    accessories: ClothingItem[];
  } {
    const categorized = {
      tops: [] as ClothingItem[],
      bottoms: [] as ClothingItem[],
      outerwear: [] as ClothingItem[],
      dresses: [] as ClothingItem[],
      footwear: [] as ClothingItem[],
      accessories: [] as ClothingItem[]
    };

    items.forEach(item => {
      const categoryType = item.categoryType || this.inferCategoryType(item.category);
      if (categorized[categoryType]) {
        categorized[categoryType].push(item);
      }
    });

    return categorized;
  }

  /**
   * Infer category type from category name
   */
  private inferCategoryType(category: string): 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories' {
    const categoryLower = category.toLowerCase();
    
    if (categoryLower.includes('top') || categoryLower.includes('shirt') || categoryLower.includes('blouse')) {
      return 'tops';
    } else if (categoryLower.includes('bottom') || categoryLower.includes('pant') || categoryLower.includes('jean') || 
               categoryLower.includes('short') || categoryLower.includes('trouser')) {
      return 'bottoms';
    } else if (categoryLower.includes('outerwear') || categoryLower.includes('jacket') || categoryLower.includes('coat')) {
      return 'outerwear';
    } else if (categoryLower.includes('dress') || categoryLower.includes('gown')) {
      return 'dresses';
    } else if (categoryLower.includes('shoe') || categoryLower.includes('footwear') || categoryLower.includes('sneaker')) {
      return 'footwear';
    } else {
      return 'accessories';
    }
  }

  /**
   * Validate outfit combination for try-on
   */
  private validateOutfitCombination(items: ClothingItem[]): { valid: boolean; message?: string } {
    const categorized = this.categorizeClothingItems(items);
    
    // Check for conflicting combinations
    if (categorized.dresses.length > 0 && (categorized.tops.length > 0 || categorized.bottoms.length > 0)) {
      return {
        valid: false,
        message: 'Cannot combine dresses with separate tops or bottoms'
      };
    }

    // Check for excessive items in same category
    if (categorized.tops.length > 2) {
      return {
        valid: false,
        message: 'Too many top items selected (maximum 2: base + outerwear)'
      };
    }

    if (categorized.bottoms.length > 1) {
      return {
        valid: false,
        message: 'Multiple bottom items selected (only one allowed)'
      };
    }

    return { valid: true };
  }

  /**
   * Prepare clothing items for try-on with proper ordering
   */
  private prepareClothingItemsForTryOn(items: ClothingItem[]): ClothingItem[] {
    const categorized = this.categorizeClothingItems(items);
    const orderedItems: ClothingItem[] = [];

    // Order: bottoms/dresses first, then tops, then outerwear, then accessories, then footwear
    orderedItems.push(...categorized.dresses);
    orderedItems.push(...categorized.bottoms);
    orderedItems.push(...categorized.tops.filter(item => !item.category.toLowerCase().includes('jacket')));
    orderedItems.push(...categorized.outerwear);
    orderedItems.push(...categorized.tops.filter(item => item.category.toLowerCase().includes('jacket')));
    orderedItems.push(...categorized.accessories);
    orderedItems.push(...categorized.footwear);

    // Assign priority based on order
    return orderedItems.map((item, index) => ({
      ...item,
      priority: index + 1
    }));
  }

  /**
   * Start virtual try-on process - uses local AI or Supabase Edge Function based on feature flag
   */
  async startVirtualTryOn(request: VirtualTryOnRequest): Promise<VirtualTryOnResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Check if local processing is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIRTUAL_TRYON) {
        console.log('🎯 Using local virtual try-on processing');
        return this.startLocalVirtualTryOn(request, user);
      }

      console.log('🌐 Using Supabase Edge Function virtual try-on processing');
      return this.startEdgeFunctionVirtualTryOn(request, user);
    } catch (error) {
      console.error('Virtual try-on failed:', error);
      return {
        success: false,
        message: 'Failed to start virtual try-on',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Start virtual try-on using local AI processing
   */
  private async startLocalVirtualTryOn(request: VirtualTryOnRequest, user: any): Promise<VirtualTryOnResponse> {
    try {
      // Validate clothing combination if multiple items
      if (request.clothingItems.length > 1) {
        const validation = this.validateOutfitCombination(request.clothingItems);
        if (!validation.valid) {
          return {
            success: false,
            message: validation.message || 'Invalid clothing combination',
            error: 'INVALID_COMBINATION'
          };
        }
      }

      // Prepare items with proper ordering
      const preparedItems = this.prepareClothingItemsForTryOn(request.clothingItems);

      // Convert to local service format
      const localRequest = {
        userId: user.id,
        avatarId: request.avatarId,
        clothingItems: preparedItems.map(item => ({
          id: item.id,
          imageUrl: item.imageUrl || item.image, // Handle both field names for compatibility
          name: item.name,
          category: item.category,
          categoryType: item.categoryType || this.inferCategoryType(item.category),
          priority: item.priority
        })),
        tryOnMode: request.tryOnMode || (preparedItems.length > 1 ? 'outfit' : 'single'),
        qualityLevel: 'high' as const,
        metadata: {
          hasBottoms: preparedItems.some(item => this.inferCategoryType(item.category) === 'bottoms'),
          hasTops: preparedItems.some(item => this.inferCategoryType(item.category) === 'tops'),
          hasOuterwear: preparedItems.some(item => this.inferCategoryType(item.category) === 'outerwear'),
          totalItems: preparedItems.length
        }
      };

      console.log('🚀 Starting local virtual try-on:', {
        userId: localRequest.userId,
        avatarId: localRequest.avatarId,
        itemCount: localRequest.clothingItems.length,
        tryOnMode: localRequest.tryOnMode
      });

      const result = await this.localTryOnService.performTryOn(localRequest);

      // Convert local response to expected format
      return {
        success: result.success,
        message: result.message,
        tryonResultId: result.tryOnId,
        executionId: result.executionId,
        error: result.error
      };
    } catch (error) {
      console.error('❌ Local virtual try-on failed:', error);
      return {
        success: false,
        message: 'Failed to start local virtual try-on',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Start virtual try-on using Supabase Edge Function (legacy)
   */
  private async startEdgeFunctionVirtualTryOn(request: VirtualTryOnRequest, user: any): Promise<VirtualTryOnResponse> {
    try {
      // Validate clothing combination if multiple items
      if (request.clothingItems.length > 1) {
        const validation = this.validateOutfitCombination(request.clothingItems);
        if (!validation.valid) {
          return {
            success: false,
            message: validation.message || 'Invalid clothing combination',
            error: 'INVALID_COMBINATION'
          };
        }
      }

      // Prepare items with proper ordering
      const preparedItems = this.prepareClothingItemsForTryOn(request.clothingItems);

      // Enhanced request with category information and user ID
      const enhancedRequest = {
        ...request,
        userId: user.id, // Include user ID for edge function
        clothingItems: preparedItems,
        tryOnMode: request.tryOnMode || (preparedItems.length > 1 ? 'outfit' : 'single'),
        metadata: {
          hasBottoms: preparedItems.some(item => this.inferCategoryType(item.category) === 'bottoms'),
          hasTops: preparedItems.some(item => this.inferCategoryType(item.category) === 'tops'),
          hasOuterwear: preparedItems.some(item => this.inferCategoryType(item.category) === 'outerwear'),
          totalItems: preparedItems.length
        }
      };

      console.log('Starting virtual try-on with enhanced request:', {
        userId: enhancedRequest.userId,
        avatarId: enhancedRequest.avatarId,
        itemCount: enhancedRequest.clothingItems.length,
        tryOnMode: enhancedRequest.tryOnMode,
        metadata: enhancedRequest.metadata
      });

      const { data, error } = await supabase.functions.invoke('virtual-tryon-direct', {
        body: enhancedRequest
      });

      if (error) {
        console.error('❌ Edge function error:', error);
        throw new Error(`Edge function virtual-tryon-direct failed: ${error.message}`);
      }

      return data;
    } catch (error) {
      console.error('❌ Edge function virtual try-on failed:', error);
      // Provide helpful error message
      throw new Error(`Direct Edge function processing failed: ${error.message || 'Unknown error'}`);
    }
  }

  /**
   * Get user's avatars
   */
  async getUserAvatars(): Promise<UserAvatar[]> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { data, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(error.message);
      }

      return data || [];
    } catch (error) {
      console.error('Failed to get user avatars:', error);
      return [];
    }
  }

  /**
   * Get user's primary avatar
   */
  async getPrimaryAvatar(): Promise<UserAvatar | null> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { data, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_primary', true)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116 = no rows found
        throw new Error(error.message);
      }

      return data;
    } catch (error) {
      console.error('Failed to get primary avatar:', error);
      return null;
    }
  }

  /**
   * Set an avatar as primary
   */
  async setPrimaryAvatar(avatarId: string): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // First, unset all other avatars as primary
      await supabase
        .from('user_avatars')
        .update({ is_primary: false })
        .eq('user_id', user.id);

      // Then set the selected avatar as primary
      const { error } = await supabase
        .from('user_avatars')
        .update({ is_primary: true })
        .eq('id', avatarId)
        .eq('user_id', user.id);

      if (error) {
        throw new Error(error.message);
      }

      return true;
    } catch (error) {
      console.error('Failed to set primary avatar:', error);
      return false;
    }
  }

  /**
   * Get virtual try-on results for user
   */
  async getTryOnResults(): Promise<TryOnResult[]> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(error.message);
      }

      return data || [];
    } catch (error) {
      console.error('Failed to get try-on results:', error);
      return [];
    }
  }

  /**
   * Get a specific try-on result
   */
  async getTryOnResult(tryonResultId: string): Promise<TryOnResult | null> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('id', tryonResultId)
        .eq('user_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116 = no rows found
        throw new Error(error.message);
      }

      return data;
    } catch (error) {
      console.error('Failed to get try-on result:', error);
      return null;
    }
  }

  /**
   * Poll for try-on result completion
   */
  async pollTryOnResult(tryonResultId: string, maxAttempts: number = 30): Promise<TryOnResult | null> {
    let attempts = 0;
    
    while (attempts < maxAttempts) {
      const result = await this.getTryOnResult(tryonResultId);
      
      if (result) {
        if (result.processing_status === 'completed' || result.processing_status === 'failed') {
          return result;
        }
      }
      
      // Wait 3 seconds before next attempt
      await new Promise(resolve => setTimeout(resolve, 3000));
      attempts++;
    }
    
    return null; // Timeout
  }

  /**
   * Delete a try-on result
   */
  async deleteTryOnResult(tryonResultId: string): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { error } = await supabase
        .from('virtual_tryon_results')
        .delete()
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) {
        throw new Error(error.message);
      }

      return true;
    } catch (error) {
      console.error('Failed to delete try-on result:', error);
      return false;
    }
  }

  /**
   * Save a try-on result to user's saved items
   */
  async saveTryOnResult(tryonResultId: string): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { error } = await supabase
        .from('virtual_tryon_results')
        .update({ is_saved: true })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) {
        throw new Error(error.message);
      }

      return true;
    } catch (error) {
      console.error('Failed to save try-on result:', error);
      return false;
    }
  }

  /**
   * Rate a try-on result
   */
  async rateTryOnResult(tryonResultId: string, rating: number): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      if (rating < 1 || rating > 5) {
        throw new Error('Rating must be between 1 and 5');
      }

      const { error } = await supabase
        .from('virtual_tryon_results')
        .update({ user_rating: rating })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) {
        throw new Error(error.message);
      }

      return true;
    } catch (error) {
      console.error('Failed to rate try-on result:', error);
      return false;
    }
  }

  /**
   * Suggest outfit combinations from available wardrobe items
   */
  async suggestOutfitCombinations(wardrobeItems: ClothingItem[]): Promise<ClothingItem[][]> {
    try {
      const categorized = this.categorizeClothingItems(wardrobeItems);
      const outfitSuggestions: ClothingItem[][] = [];

      // Suggest basic combinations
      // 1. Top + Bottom combinations
      categorized.tops.forEach(top => {
        categorized.bottoms.forEach(bottom => {
          const combination = [top, bottom];
          if (this.validateOutfitCombination(combination).valid) {
            outfitSuggestions.push(combination);
          }
        });
      });

      // 2. Dress as standalone
      categorized.dresses.forEach(dress => {
        outfitSuggestions.push([dress]);
      });

      // 3. Top + Bottom + Outerwear combinations
      categorized.tops.forEach(top => {
        categorized.bottoms.forEach(bottom => {
          categorized.outerwear.forEach(outerwear => {
            const combination = [top, bottom, outerwear];
            if (this.validateOutfitCombination(combination).valid) {
              outfitSuggestions.push(combination);
            }
          });
        });
      });

      // Limit to top 10 suggestions to avoid overwhelming the user
      return outfitSuggestions.slice(0, 10);
    } catch (error) {
      console.error('Failed to suggest outfit combinations:', error);
      return [];
    }
  }

  /**
   * Helper method to check if an item is suitable for bottoms try-on
   */
  isBottomItem(item: ClothingItem): boolean {
    const categoryType = item.categoryType || this.inferCategoryType(item.category);
    return categoryType === 'bottoms' || categoryType === 'dresses';
  }

  /**
   * Helper method to check if an item is suitable for tops try-on
   */
  isTopItem(item: ClothingItem): boolean {
    const categoryType = item.categoryType || this.inferCategoryType(item.category);
    return categoryType === 'tops' || categoryType === 'outerwear';
  }

  /**
   * Generate video for an existing try-on result (Bring to Life feature)
   */
  async generateVideoForResult(tryOnResultId: string): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Check if local video generation is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIDEO_GENERATION) {
        console.log('🎯 Using local video generation');
        return this.generateLocalVideoForResult(tryOnResultId, user);
      }

      console.log('🌐 Using n8n webhook video generation');
      return this.generateN8nVideoForResult(tryOnResultId, user);
    } catch (error) {
      console.error('Video generation failed:', error);
      return {
        success: false,
        message: 'Failed to start video generation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Generate video using local AI service
   */
  private async generateLocalVideoForResult(tryOnResultId: string, user: any): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      // Get the existing try-on result
      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      if (!tryOnResult.result_image_url) {
        throw new Error('No image available for video generation');
      }

      if (tryOnResult.result_video_url) {
        return {
          success: false,
          message: 'Video already exists for this try-on result',
          error: 'VIDEO_ALREADY_EXISTS'
        };
      }

      console.log('🚀 Starting local video generation:', {
        tryOnResultId,
        imageUrl: tryOnResult.result_image_url.substring(0, 50) + '...'
      });

      const videoRequest = {
        userId: user.id,
        tryOnResultId: tryOnResultId,
        imageUrl: tryOnResult.result_image_url,
        duration: 5,
        qualityLevel: 'high' as const,
        motionType: 'fashion_show' as const,
        metadata: {
          originalTryOnResult: tryOnResult.id
        }
      };

      const result = await this.localVideoService.generateVideo(videoRequest);

      return {
        success: result.success,
        message: result.message,
        error: result.error
      };
    } catch (error) {
      console.error('❌ Local video generation failed:', error);
      return {
        success: false,
        message: 'Failed to start local video generation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Generate video using n8n webhook (legacy)
   */
  private async generateN8nVideoForResult(tryOnResultId: string, user: any): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      // Get the existing try-on result
      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      if (!tryOnResult.result_image_url) {
        throw new Error('No image available for video generation');
      }

      if (tryOnResult.result_video_url) {
        return {
          success: false,
          message: 'Video already exists for this try-on result',
          error: 'VIDEO_ALREADY_EXISTS'
        };
      }

      // Update status to indicate video generation started
      await supabase
        .from('virtual_tryon_results')
        .update({
          processing_status: 'processing',
          updated_at: new Date().toISOString()
        })
        .eq('id', tryOnResultId)
        .eq('user_id', user.id);

      // Call the new n8n video creation webhook directly
      const videoWebhookUrl = process.env.EXPO_PUBLIC_N8N_VIDEO_WEBHOOK_URL || process.env.N8N_VIDEO_WEBHOOK_URL || 'https://jabaranks7.app.n8n.cloud/webhook/video-creation';
      const videoRequest = {
        tryOnResultId: tryOnResultId,
        userId: user.id,
        prompt: 'Fashion model showing off their new outfit, natural pose, professional fashion photography, smooth movement, they turn 360 to show the beauty of the dress',
        duration: 5,
        aspectRatio: '9:16',
        cfgScale: 0.7
      };

      console.log('🎬 Starting video generation for existing try-on result:', {
        tryOnResultId,
        imageUrl: tryOnResult.result_image_url,
        webhookUrl: videoWebhookUrl
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000); // 90 second timeout for video generation

      const response = await fetch(videoWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(videoRequest),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Video webhook error:', errorText);

        // Reset processing status if video generation failed to start
        await supabase
          .from('virtual_tryon_results')
          .update({
            processing_status: 'completed',
            updated_at: new Date().toISOString()
          })
          .eq('id', tryOnResultId)
          .eq('user_id', user.id);

        throw new Error(`Video generation failed: ${response.status} ${response.statusText}`);
      }

      const responseData = await response.json();
      console.log('✅ Video generation response:', responseData);

      return {
        success: true,
        message: 'Video generation started successfully'
      };
    } catch (error) {
      console.error('n8n video generation failed:', error);

      // Reset processing status on any error
      try {
        await supabase
          .from('virtual_tryon_results')
          .update({
            processing_status: 'completed',
            updated_at: new Date().toISOString()
          })
          .eq('id', tryOnResultId)
          .eq('user_id', user.id);
      } catch (resetError) {
        console.error('Failed to reset processing status:', resetError);
      }

      throw error;
    }
  }

  /**
   * Poll for video generation completion
   */
  async pollVideoGeneration(tryOnResultId: string, maxAttempts: number = 30): Promise<TryOnResult | null> {
    let attempts = 0;
    
    console.log(`🔄 Starting video generation polling for ${tryOnResultId} (max ${maxAttempts} attempts)`);
    
    while (attempts < maxAttempts) {
      const result = await this.getTryOnResult(tryOnResultId);
      
      console.log(`📊 Polling attempt ${attempts + 1}/${maxAttempts}:`, {
        hasResult: !!result,
        status: result?.processing_status,
        hasVideo: !!result?.result_video_url,
        hasImage: !!result?.result_image_url
      });
      
      if (result) {
        // Check if video generation is complete (has video URL or failed)
        if (result.result_video_url || result.processing_status === 'failed') {
          console.log('✅ Video generation completed or failed:', {
            status: result.processing_status,
            hasVideo: !!result.result_video_url,
            errorMessage: result.error_message
          });
          return result;
        }
      }
      
      // Wait 5 seconds before next attempt (video generation takes longer)
      await new Promise(resolve => setTimeout(resolve, 5000));
      attempts++;
    }
    
    console.log('⏰ Video generation polling timed out after', maxAttempts, 'attempts');
    return null; // Timeout
  }

  /**
   * Update the processing status of a try-on result
   */
  async updateTryOnStatus(tryonResultId: string, status: 'pending' | 'processing' | 'completed' | 'failed'): Promise<boolean> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        console.error('❌ User not authenticated');
        return false;
      }

      const { error } = await supabase
        .from('virtual_tryon_results')
        .update({
          processing_status: status,
          updated_at: new Date().toISOString()
        })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) {
        console.error('❌ Error updating try-on status:', error);
        return false;
      }

      console.log(`✅ Updated try-on ${tryonResultId} status to: ${status}`);
      return true;
    } catch (error) {
      console.error('❌ Failed to update try-on status:', error);
      return false;
    }
  }
}

export const virtualTryOnService = new VirtualTryOnService();
export default virtualTryOnService; 