import { supabase } from '../lib/supabase';
import { getCurrentUser } from '../lib/supabase';
import { LocalVirtualTryOnService, LocalVideoService } from './ai';
import { AIServiceConfig } from './ai/base';
import { SUBSCRIPTION_TIERS, getTierIntroTryOnCredits, SubscriptionTierKey } from '../constants/subscriptions';

/**
 * Custom error class for try-on service errors with HTTP status codes
 */
export class TryOnServiceError extends Error {
  constructor(
    message: string,
    public code?: string,
    public status?: number
  ) {
    super(message);
    this.name = 'TryOnServiceError';
  }
}

// Types for virtual try-on service
export interface AvatarCreationRequest {
  imageUri?: string; // React Native file URI (will be uploaded to Storage)
  userPhotoBase64?: string;
  userPhotoUrl?: string;
  avatarType?: 'custom' | 'generic';
  gender?: 'male' | 'female';
}

export interface AvatarCreationResponse {
  success: boolean;
  message: string;
  avatarId?: string;
  avatarUrl?: string;
  executionId?: string;
  processingTime?: number;
  error?: string;
}

export interface ClothingItem {
  id: string;
  image: string;
  imageUrl?: string;
  name: string;
  category: string;
  categoryType?: 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'shoes' | 'accessories';
  inputSource?: 'flat_lay' | 'original';
  inputDimensions?: {
    width?: number;
    height?: number;
    ratio?: number;
  };
  priority?: number; // For ordering when multiple items are tried on
}

export interface VirtualTryOnRequest {
  avatarId: string;
  avatarUrl?: string; // Custom avatar URL for composite try-ons (uses canvas result)
  baseTryOnResultId?: string; // ID of previous try-on result used as base for layering
  clothingItems: ClothingItem[];
  clothingItemData?: any;
  debugMetadata?: Record<string, any>;
  workflowMode?: 'one_shot_outfit';
  identityLock?: {
    enabled?: boolean;
    strict?: boolean;
    minConfidence?: number;
  };
  tryOnMode?: 'single' | 'outfit'; // single item or complete outfit
}

export interface VirtualTryOnResponse {
  success: boolean;
  message: string;
  tryonResultId?: string;
  executionId?: string;
  processingStrategy?: 'single_pass' | 'three_item_two_pass';
  passCount?: number;
  passValidationSummary?: Array<Record<string, any>>;
  n8nExecutionId?: string;
  estimatedWaitTime?: string;
  variationImageUrl?: string;
  variation?: TryOnVariation;
  baseVariation?: TryOnVariation | null;
  error?: string;
  errorCode?: string; // Error codes: IDENTITY_LOCK_MISMATCH, FRAME_LOCK_MISMATCH, TRYON_LIMIT_EXCEEDED, TRYON_DAILY_RATE_LIMIT, TRYON_HOURLY_RATE_LIMIT
  errorStatus?: number; // HTTP status: 402 (payment required), 429 (rate limit), etc.
}

export interface TryOnVariation {
  id: string;
  user_id: string;
  tryon_result_id: string;
  variation_type: 'base' | 'pose' | 'scene' | 'color' | 'look';
  variation_value: string | null;
  image_url: string;
  metadata?: Record<string, any> | null;
  created_at: string;
}

export interface TryOnResult {
  id: string;
  user_id: string;
  avatar_id?: string;
  clothing_item_id?: string;
  clothing_item_data?: any;
  base_tryon_result_id?: string; // ID of previous try-on used as base for this composite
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
  gemini_model_used?: string | null;
  supports_variations?: boolean;
  available_poses?: string[] | null;
  available_scenes?: string[] | null;
  variations?: TryOnVariation[];
  profile_gallery_variations?: TryOnVariation[];
  session_root_result_id?: string;
  session_result_ids?: string[];
  session_cover_result_id?: string;
  created_at: string;
  updated_at: string;
}

interface VideoGenerationOptions {
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
  imageUrl?: string | null;
  originalImageUrl?: string | null;
  prompt?: string | null;
  sceneDescription?: string | null;
  targetGender?: 'male' | 'female' | 'unisex' | null;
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
   * Create a user avatar using the Gemini image generation edge function
   * Old fal.ai implementation preserved as fallback (commented out below)
   */
  async createAvatar(request: AvatarCreationRequest): Promise<AvatarCreationResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // NEW: Use Gemini for avatar creation
      console.log('🎨 Using Gemini image generation for avatar creation');
      return this.createGeminiAvatar(request, user);

      /* OLD CODE - Commented out for fallback to fal.ai if needed
      // Check if local processing is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_AVATAR_CREATION) {
        console.log('🎯 Using local avatar creation processing');
        return this.startLocalAvatarCreation(request, user);
      }

      console.log('🌐 Using Supabase Edge Function avatar creation processing');
      return this.startEdgeFunctionAvatarCreation(request, user);
      */
    } catch (error) {
      console.error('Avatar creation failed:', error);
      return {
        success: false,
        message: 'Failed to create avatar',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /* OLD CODE - fal.ai avatar creation methods (commented out for fallback)
   * To revert to fal.ai:
   * 1. Uncomment this section
   * 2. Update createAvatar() to call these methods instead of createGeminiAvatar()
   * 3. Comment out the new Gemini methods
   * Estimated rollback time: ~5 minutes
   */
  /*
  /**
   * Create avatar using Supabase Edge Function (direct fal.ai integration)
   * /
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
   * /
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
  */

  /**
   * Create avatar using the Gemini image generation edge function
   * Single-API approach with server-managed model selection
   */
  private async createGeminiAvatar(request: AvatarCreationRequest, user: any): Promise<AvatarCreationResponse> {
    try {
      console.log('🎨 Starting Gemini avatar creation');

      let photoUrl = request.userPhotoUrl;
      const gender = request.gender === 'male' ? 'male' : 'female';
      console.log('🚻 Gemini avatar gender preference:', gender);

      // If imageUri is provided (from app), upload to Storage first (like try-on does)
      if (request.imageUri) {
        console.log('📤 Starting Storage upload from URI:', request.imageUri.substring(0, 50) + '...');

        try {
          // Fetch the file from React Native file system
          console.log('📥 Fetching file from React Native filesystem...');
          const fileResponse = await fetch(request.imageUri);

          if (!fileResponse.ok) {
            throw new Error(`Failed to read file: ${fileResponse.status} ${fileResponse.statusText}`);
          }

          // React Native doesn't have .blob() - use .arrayBuffer() instead
          const arrayBuffer = await fileResponse.arrayBuffer();
          console.log('✅ File fetched, size:', arrayBuffer.byteLength, 'bytes');

          // Create unique filename
          const filename = `avatar-source-${user.id}-${Date.now()}.jpg`;
          const filePath = `${user.id}/avatars/${filename}`; // Include user ID in path for RLS
          console.log('📂 Upload path:', filePath);

          // Upload to Supabase Storage
          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(filePath, arrayBuffer, {
              contentType: 'image/jpeg',
              upsert: true // Allow overwrite
            });

          if (uploadError) {
            console.error('❌ Storage upload error:', uploadError);
            throw new Error(`Storage upload failed: ${uploadError.message}`);
          }

          console.log('✅ Upload successful:', uploadData?.path);

          // Get public URL
          const { data: urlData } = supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);

          if (!urlData?.publicUrl) {
            throw new Error('Failed to get public URL from Storage');
          }

          photoUrl = urlData.publicUrl;
          console.log('✅ Public URL generated:', photoUrl);

        } catch (uploadErr) {
          console.error('❌ Storage upload process failed:', uploadErr);
          throw new Error(`Failed to upload image to Storage: ${uploadErr.message}`);
        }
      }

      // Verify we have either photoUrl or userPhotoBase64
      if (!photoUrl && !request.userPhotoBase64) {
        throw new Error('No image data provided - imageUri upload failed and no base64 data available');
      }

      // Get auth session
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      // Prepare headers
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
        console.log('🔐 Using authenticated request');
      }

      // Use fetch() instead of supabase.functions.invoke() to get detailed error messages
      const response = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/gemini-virtual-tryon`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            operation: 'create_avatar',
            userId: user.id,
            userPhotoBase64: request.userPhotoBase64,
            userPhotoUrl: photoUrl,
            gender
          })
        }
      );

      console.log('📊 Gemini Response Status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Gemini Edge Function Error Response:', errorText);
        throw new Error(`Gemini avatar creation failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json();
      const resultData = data?.data ?? {};

      if (!data.success) {
        const errorMessage = data.error || resultData.error || 'Gemini avatar creation failed';
        console.error('❌ Gemini returned success=false:', errorMessage);
        throw new Error(errorMessage);
      }

      const avatarId = resultData.avatarId || data.avatarId;
      const avatarUrl = resultData.avatarUrl || data.avatarUrl;
      const processingTime = resultData.processingTime || data.processingTime || 0;

      console.log('✅ Gemini avatar creation completed:', avatarId);

      return {
        success: true,
        message: 'Avatar created successfully with Gemini',
        avatarId,
        avatarUrl,
        processingTime
      };

    } catch (error) {
      console.error('❌ Gemini avatar creation failed:', error);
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
    shoes: ClothingItem[];
    accessories: ClothingItem[];
  } {
    const categorized = {
      tops: [] as ClothingItem[],
      bottoms: [] as ClothingItem[],
      outerwear: [] as ClothingItem[],
      dresses: [] as ClothingItem[],
      shoes: [] as ClothingItem[],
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
    } else if (categoryLower.includes('shoe') || categoryLower.includes('shoes') || categoryLower.includes('sneaker') ||
               categoryLower.includes('boot') || categoryLower.includes('heel') || categoryLower.includes('sandal')) {
      return 'footwear';
    } else if (categoryLower.includes('bag') || categoryLower.includes('purse') || categoryLower.includes('handbag') ||
               categoryLower.includes('backpack') || categoryLower.includes('clutch') || categoryLower.includes('tote')) {
      return 'accessories';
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
    orderedItems.push(...categorized.shoes);

    // Assign priority based on order
    return orderedItems.map((item, index) => ({
      ...item,
      priority: index + 1
    }));
  }

  /**
   * Check if user has available try-on credits
   * Prevents unnecessary server calls and provides better UX
   */
  private async checkUserCredits(userId: string): Promise<{
    hasCredits: boolean;
    message: string;
    remainingCredits?: number;
    tier?: SubscriptionTierKey;
  }> {
    try {
      const allowUnlimited =
        (process.env.EXPO_PUBLIC_ALLOW_UNLIMITED_TRYONS || '').toLowerCase() === 'true';

      if (allowUnlimited) {
        return {
          hasCredits: true,
          message: 'Unlimited try-ons enabled (test mode)',
          remainingCredits: Number.POSITIVE_INFINITY,
          tier: 'free',
        };
      }

      // Fetch user profile for subscription tier
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('subscription_tier, intro_period_expires_at')
        .eq('id', userId)
        .maybeSingle();

      if (profileError) {
        console.error('Profile fetch error:', profileError);
        // Don't block on profile error - let server handle it
        return { hasCredits: true, message: 'Credit check skipped' };
      }

      const subscriptionTier = (profile?.subscription_tier ?? 'free') as SubscriptionTierKey;
      const introPeriodExpiresAt = profile?.intro_period_expires_at;
      const isIntroPeriod = introPeriodExpiresAt
        ? new Date(introPeriodExpiresAt) > new Date()
        : false;

      const tierConfig = SUBSCRIPTION_TIERS[subscriptionTier];

      // Fetch current month's usage balance
      const nowIso = new Date().toISOString();
      const { data: usageBalance, error: usageError } = await supabase
        .from('usage_balances')
        .select('*')
        .eq('user_id', userId)
        .lte('period_start', nowIso)
        .gt('period_end', nowIso)
        .maybeSingle();

      if (usageError) {
        console.warn('Usage balance fetch error:', usageError);
        // Don't block on usage error - let server handle it
        return { hasCredits: true, message: 'Credit check skipped' };
      }

      // Calculate credits
      const tryOnCreditsTotal = usageBalance?.tryon_credits_total && usageBalance.tryon_credits_total > 0
        ? usageBalance.tryon_credits_total
        : getTierIntroTryOnCredits(subscriptionTier, isIntroPeriod);

      const tryOnCreditsUsed = usageBalance?.tryon_credits_used ?? 0;
      const tryOnCreditsRemaining = Math.max(tryOnCreditsTotal - tryOnCreditsUsed, 0);

      // Check if credits available
      if (tryOnCreditsRemaining === 0) {
        const tierName = tierConfig.name;
        const upgradeMessage = subscriptionTier === 'free'
          ? 'Upgrade to Starter ($12/mo) for 60 try-ons per month!'
          : subscriptionTier === 'starter'
          ? 'Upgrade to Creator Pro ($29/mo) for 200 try-ons per month!'
          : 'Your monthly credits are exhausted. They will reset next month.';

        return {
          hasCredits: false,
          message: `No try-on credits remaining. ${upgradeMessage}`,
          remainingCredits: 0,
          tier: subscriptionTier
        };
      }

      // Credits available
      return {
        hasCredits: true,
        message: 'Credits available',
        remainingCredits: tryOnCreditsRemaining,
        tier: subscriptionTier
      };

    } catch (error) {
      console.error('Credit check error:', error);
      // Don't block user on error - let server handle validation
      return { hasCredits: true, message: 'Credit check failed' };
    }
  }

  /**
   * Start virtual try-on process using the Gemini image generation edge function
   * Old fal.ai implementation preserved as fallback (commented out below)
   */
  async startVirtualTryOn(request: VirtualTryOnRequest): Promise<VirtualTryOnResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Client-side credit validation - prevent unnecessary server calls
      const creditCheck = await this.checkUserCredits(user.id);
      if (!creditCheck.hasCredits) {
        return {
          success: false,
          message: creditCheck.message,
          error: 'INSUFFICIENT_CREDITS'
        };
      }

      // NEW: Use Gemini for virtual try-on
      console.log('👗 Using Gemini for virtual try-on (model decided by edge function)');
      return this.startGeminiVirtualTryOn(request, user);

      /* OLD CODE - Commented out for fallback to fal.ai if needed
      // Check if local processing is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIRTUAL_TRYON) {
        console.log('🎯 Using local virtual try-on processing');
        return this.startLocalVirtualTryOn(request, user);
      }

      console.log('🌐 Using Supabase Edge Function virtual try-on processing');
      return this.startEdgeFunctionVirtualTryOn(request, user);
      */
    } catch (error) {
      console.error('Virtual try-on failed:', error);
      return {
        success: false,
        message: 'Failed to start virtual try-on',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /* OLD CODE - fal.ai virtual try-on methods (commented out for fallback)
   * To revert to fal.ai:
   * 1. Uncomment this section
   * 2. Update startVirtualTryOn() to call these methods instead of startGeminiVirtualTryOn()
   * 3. Comment out the new Gemini methods
   */
  /*
  /**
   * Start virtual try-on using local AI processing
   * /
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
   * /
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
  */

  /**
   * Start virtual try-on using the Gemini image generation edge function
   * Single-API approach with support for dynamic pose/scene/color variations
   */
  private async logRecentTryOnSnapshots(userId: string): Promise<void> {
    try {
      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('id, avatar_id, created_at, processing_metadata')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(3);

      if (error) {
        console.warn('⚠️ Failed to fetch recent try-on snapshots:', error.message);
        return;
      }

      const snapshots = (data || []).map((entry: any) => {
        const metadata = (entry?.processing_metadata || {}) as Record<string, any>;
        const baseFrame = metadata.base_frame || null;
        const identityLock = metadata.identity_lock || null;
        return {
          id: entry.id,
          avatarId: entry.avatar_id,
          createdAt: entry.created_at,
          baseFrame,
          identityLock
        };
      });

      console.log('🧪 Recent try-on snapshots (pre-request):', snapshots);
    } catch (error) {
      console.warn('⚠️ Unexpected error while logging try-on snapshots:', error);
    }
  }

  private async startGeminiVirtualTryOn(request: VirtualTryOnRequest, user: any): Promise<VirtualTryOnResponse> {
    try {
      console.log('👗 Starting Gemini virtual try-on');
      await this.logRecentTryOnSnapshots(user.id);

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

      console.log('🎯 Prepared clothing items for try-on:', preparedItems.map(item => ({
        name: item.name,
        originalCategory: item.category,
        categoryType: item.categoryType
      })));

      const response = await supabase.functions.invoke('gemini-virtual-tryon', {
        body: {
          operation: 'virtual_tryon',
          userId: user.id,
          avatarId: request.avatarId,
          avatarUrl: request.avatarUrl,
          baseTryOnResultId: request.baseTryOnResultId,
          workflowMode: request.workflowMode,
          identityLock: request.identityLock ?? null,
          requestMetadata: request.debugMetadata ?? null,
          clothingItems: preparedItems.map(item => {
            // Normalize category to match edge function expectations
            const categoryType = item.categoryType || this.inferCategoryType(item.category);
            let normalizedCategory: 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag';

            if (categoryType === 'tops') {
              normalizedCategory = 'top';
            } else if (categoryType === 'bottoms') {
              normalizedCategory = 'bottom';
            } else if (categoryType === 'dresses') {
              normalizedCategory = 'dress';
            } else if (categoryType === 'outerwear') {
              normalizedCategory = 'outerwear';
            } else if (categoryType === 'shoes' || categoryType === 'footwear') {
              normalizedCategory = 'shoes';
            } else if (categoryType === 'accessories') {
              normalizedCategory = 'bag';
            } else {
              // Unexpected category - log warning and default to accessories
              console.warn(`⚠️ Unexpected category type: ${categoryType}, defaulting to 'bag'`);
              normalizedCategory = 'bag';
            }

            console.log(`📦 Normalized item: "${item.name}" | ${item.category} → ${normalizedCategory}`);

            return {
              imageUrl: item.image || item.imageUrl, // Support both property names
              category: normalizedCategory,
              name: item.name,
              inputSource: item.inputSource || 'original',
              inputDimensions: item.inputDimensions || null
            };
          })
        }
      });

      // Handle Edge Function errors (credit limits, etc.)
      if (response.error) {
        console.error('❌ Edge Function error:', response.error);

        // Extract error details from response
        let result: any = response.data;
        let rawEdgeErrorBody: string | null = null;
        const errorContext = response.error.context as { status?: number; text?: () => Promise<string> } | undefined;

        // For FunctionsHttpError, parse raw HTTP body to preserve real server error details
        if (!result && errorContext && typeof errorContext.text === 'function') {
          try {
            rawEdgeErrorBody = await errorContext.text();
            console.error('❌ Edge Function HTTP error body:', rawEdgeErrorBody);
            result = JSON.parse(rawEdgeErrorBody);
          } catch (contextReadError) {
            console.warn('⚠️ Could not parse edge function error body:', contextReadError);
          }
        }

        let errorMessage = 'Virtual try-on failed';
        let errorCode: string | undefined;
        let statusCode: number | undefined;

        // Try to extract structured error information
        if (result && result.error) {
          errorMessage = result.error;
          errorCode = result.code;
          statusCode = result.status || errorContext?.status;
        } else if (errorContext?.status) {
          statusCode = errorContext.status;
        } else if (response.error.message) {
          errorMessage = response.error.message;
        }

        if (errorCode === 'IDENTITY_LOCK_MISMATCH' || errorMessage.includes('IDENTITY_LOCK_MISMATCH')) {
          throw new TryOnServiceError(
            'Try-on couldn\'t preserve your selected avatar identity. Please retry.',
            'IDENTITY_LOCK_MISMATCH',
            statusCode || 422
          );
        }

        if (errorCode === 'FRAME_LOCK_MISMATCH' || errorMessage.includes('FRAME_LOCK_MISMATCH')) {
          throw new TryOnServiceError(
            'Try-on couldn\'t preserve your original frame. Please try again.',
            'FRAME_LOCK_MISMATCH',
            statusCode || 422
          );
        }

        // Map Gemini provider quota errors to user-friendly messaging
        const normalizedMessage = errorMessage.toLowerCase();
        if (
          errorCode === 'GEMINI_HIGH_DEMAND' ||
          normalizedMessage.includes('high demand') ||
          normalizedMessage.includes('spikes in demand') ||
          normalizedMessage.includes('try again later')
        ) {
          throw new TryOnServiceError(
            'Try-on model is busy right now. Please retry in a few seconds.',
            'GEMINI_HIGH_DEMAND',
            statusCode || 503
          );
        }

        if (
          errorCode === 'GEMINI_CONTENT_BLOCKED' ||
          normalizedMessage.includes('request blocked') ||
          normalizedMessage.includes('safety_settings') ||
          normalizedMessage.includes('prohibited_content')
        ) {
          throw new TryOnServiceError(
            "This photo can't be used for try-on.",
            'GEMINI_CONTENT_BLOCKED',
            statusCode || 422
          );
        }

        if (
          normalizedMessage.includes('quota exceeded') ||
          normalizedMessage.includes('exceeded your current quota') ||
          normalizedMessage.includes('rate limit') ||
          normalizedMessage.includes('generativelanguage.googleapis.com')
        ) {
          throw new TryOnServiceError(
            'Gemini quota exceeded for try-on model. Add billing or raise quota in Google AI Studio for this API key.',
            'GEMINI_QUOTA_EXCEEDED',
            statusCode || 429
          );
        }

        if (
          normalizedMessage.includes('request timeout after') ||
          normalizedMessage.includes('failed to send a request to the edge function')
        ) {
          throw new TryOnServiceError(
            'Try-on is taking longer than expected. Please retry once the request finishes processing.',
            'EDGE_FUNCTION_TIMEOUT',
            statusCode || 504
          );
        }

        // Parse error codes from Edge Function responses
        if (errorMessage.includes('reached your monthly try-on limit') ||
            errorMessage.includes('TRYON_LIMIT_EXCEEDED') ||
            errorCode === 'TRYON_LIMIT_EXCEEDED') {
          throw new TryOnServiceError(
            'You have reached your monthly try-on limit. Upgrade to unlock more credits.',
            'TRYON_LIMIT_EXCEEDED',
            402
          );
        }

        if (errorMessage.includes('reached today\'s try-on limit') ||
            errorMessage.includes('TRYON_DAILY_RATE_LIMIT') ||
            errorCode === 'TRYON_DAILY_RATE_LIMIT') {
          throw new TryOnServiceError(
            'You have reached today\'s try-on limit. Come back tomorrow or upgrade your plan.',
            'TRYON_DAILY_RATE_LIMIT',
            429
          );
        }

        if (errorMessage.includes('moving too fast') ||
            errorMessage.includes('TRYON_HOURLY_RATE_LIMIT') ||
            errorCode === 'TRYON_HOURLY_RATE_LIMIT') {
          throw new TryOnServiceError(
            'You are moving too fast. Please wait a bit before starting another try-on.',
            'TRYON_HOURLY_RATE_LIMIT',
            429
          );
        }

        // Throw with extracted details or generic error
        throw new TryOnServiceError(
          errorMessage,
          errorCode,
          statusCode
        );
      }

      const result = response.data;

      if (!result || !result.success) {
        // Check if the result has a user-friendly error message
        const errorMsg = result?.error || result?.message || 'Gemini virtual try-on failed';
        throw new TryOnServiceError(
          errorMsg,
          result?.code,
          result?.status
        );
      }

      // Edge function returns nested structure: { success, data: { tryonResultId, ... } }
      console.log('✅ Gemini virtual try-on completed:', result.data?.tryonResultId);

      return {
        success: true,
        message: 'Virtual try-on completed successfully',
        tryonResultId: result.data?.tryonResultId,  // Access nested tryonResultId
        executionId: result.data?.executionId,
        processingStrategy: result.data?.processingStrategy,
        passCount: result.data?.passCount,
        passValidationSummary: result.data?.passValidationSummary
      };

    } catch (error) {
      console.error('❌ Gemini virtual try-on failed:', error);

      // Preserve TryOnServiceError details
      if (error instanceof TryOnServiceError) {
        return {
          success: false,
          message: error.message,
          error: error.message,
          errorCode: error.code,
          errorStatus: error.status
        };
      }

      return {
        success: false,
        message: 'Failed to start Gemini virtual try-on',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async ensureBaseVariation(userId: string, existingResult: TryOnResult): Promise<TryOnVariation | null> {
    if (!existingResult?.id || !existingResult.result_image_url) {
      return null;
    }

    const { data, error } = await supabase
      .from('virtual_tryon_variations')
      .select('id')
      .eq('tryon_result_id', existingResult.id)
      .eq('variation_type', 'base')
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error('Failed to check for base variation:', error);
      throw new Error(error.message);
    }

    if (!data) {
      const { data: inserted, error: insertError } = await supabase
        .from('virtual_tryon_variations')
        .insert({
          user_id: userId,
          tryon_result_id: existingResult.id,
          variation_type: 'base',
          variation_value: 'Original',
          image_url: existingResult.result_image_url,
          metadata: existingResult.processing_metadata ?? null,
        })
        .select()
        .single();

      if (insertError) {
        console.error('Failed to insert base variation snapshot:', insertError);
        throw new Error(insertError.message);
      }

      return inserted as TryOnVariation;
    }

    return null;
  }

  private async saveVariationSnapshot(
    userId: string,
    tryonResultId: string,
    variationType: Exclude<TryOnVariation['variation_type'], 'look'>,
    variationValue: string | null,
    imageUrl: string,
    metadata?: Record<string, any>,
  ): Promise<TryOnVariation> {
    const { data, error } = await supabase
      .from('virtual_tryon_variations')
      .insert({
        user_id: userId,
        tryon_result_id: tryonResultId,
        variation_type: variationType,
        variation_value: variationValue,
        image_url: imageUrl,
        metadata: metadata ?? null,
      })
      .select()
      .single();

    if (error) {
      console.error('Failed to save try-on variation snapshot:', error);
      throw new Error(error.message);
    }

    return data as TryOnVariation;
  }

  /**
   * NEW GEMINI METHOD: Generate pose variation for existing try-on result
   * Dynamic pose changes while preserving outfit and styling
   */
  async generatePoseVariation(tryonResultId: string, newPose: string): Promise<VirtualTryOnResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Get existing try-on result
      const existingResult = await this.getTryOnResult(tryonResultId);
      if (!existingResult) {
        throw new Error('Try-on result not found');
      }

      if (!existingResult.result_image_url) {
        throw new Error('No image available for variation');
      }

      console.log('🎭 Generating pose variation:', newPose);

      const baseVariation = await this.ensureBaseVariation(user.id, existingResult);

      const response = await supabase.functions.invoke('gemini-virtual-tryon', {
        body: {
          operation: 'generate_variation',
          userId: user.id,
          baseImageUrl: existingResult.result_image_url,
          targetPose: newPose              // FIXED: Use targetPose instead of variationType/variationValue
        }
      });

      if (response.error) {
        throw new Error(`Pose variation error: ${response.error.message}`);
      }

      const data = response.data;
      const variationImageUrl = data?.data?.variationImageUrl;

      if (!data.success || !variationImageUrl) {
        throw new Error(data.error || 'Pose variation failed');
      }

      const variationRecord = await this.saveVariationSnapshot(
        user.id,
        tryonResultId,
        'pose',
        newPose,
        variationImageUrl,
        { pose: newPose },
      );

      await this.updateTryOnImage(tryonResultId, variationImageUrl);

      return {
        success: true,
        message: 'Pose variation generated successfully',
        tryonResultId,
        variationImageUrl,
        variation: variationRecord,
        baseVariation,
      };

    } catch (error) {
      console.error('❌ Pose variation failed:', error);
      return {
        success: false,
        message: 'Failed to generate pose variation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * NEW GEMINI METHOD: Generate scene variation for existing try-on result
   * Dynamic background/setting changes while preserving model and outfit
   */
  async generateSceneVariation(tryonResultId: string, newScene: string): Promise<VirtualTryOnResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Get existing try-on result
      const existingResult = await this.getTryOnResult(tryonResultId);
      if (!existingResult) {
        throw new Error('Try-on result not found');
      }

      if (!existingResult.result_image_url) {
        throw new Error('No image available for variation');
      }

      console.log('🎬 Generating scene variation:', newScene);

      const baseVariation = await this.ensureBaseVariation(user.id, existingResult);

      const response = await supabase.functions.invoke('gemini-virtual-tryon', {
        body: {
          operation: 'generate_variation',
          userId: user.id,
          baseImageUrl: existingResult.result_image_url,
          targetScene: newScene            // FIXED: Use targetScene instead of variationType/variationValue
        }
      });

      if (response.error) {
        throw new Error(`Scene variation error: ${response.error.message}`);
      }

      const data = response.data;
      const variationImageUrl = data?.data?.variationImageUrl;

      if (!data.success || !variationImageUrl) {
        throw new Error(data.error || 'Scene variation failed');
      }

      const variationRecord = await this.saveVariationSnapshot(
        user.id,
        tryonResultId,
        'scene',
        newScene,
        variationImageUrl,
        { scene: newScene },
      );

      await this.updateTryOnImage(tryonResultId, variationImageUrl);

      return {
        success: true,
        message: 'Scene variation generated successfully',
        tryonResultId,
        variationImageUrl,
        variation: variationRecord,
        baseVariation,
      };

    } catch (error) {
      console.error('❌ Scene variation failed:', error);
      return {
        success: false,
        message: 'Failed to generate scene variation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * NEW GEMINI METHOD: Generate color variation for clothing item
   * Dynamic color changes for specific clothing items while preserving fit and style
   */
  async generateColorVariation(
    tryonResultId: string,
    color: string,
    options: {
      itemCategory?: string;
      colorName?: string;
      targetCategory?: string; // NEW: Scope color change to specific layer
      targetItemId?: string;   // NEW: ID of item to change
      targetItemName?: string; // NEW: Name of item for better prompting
    } = {},
  ): Promise<TryOnResult | null> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { itemCategory, colorName, targetCategory, targetItemId, targetItemName } = options;

      // Get existing try-on result
      const existingResult = await this.getTryOnResult(tryonResultId);
      if (!existingResult) {
        throw new Error('Try-on result not found');
      }

      if (!existingResult.result_image_url) {
        throw new Error('No image available for variation');
      }

      console.log('🎨 Generating color variation:', color);

      const categoryText = itemCategory ? ` for the ${itemCategory}` : '';

      const baseVariation = await this.ensureBaseVariation(user.id, existingResult);

      const response = await supabase.functions.invoke('gemini-virtual-tryon', {
        body: {
          operation: 'generate_variation',
          userId: user.id,
          baseImageUrl: existingResult.result_image_url,
          targetColor: color,              // Color to change to
          targetCategory,                  // NEW: Scope to specific layer (tops, bottoms, etc.)
          targetItemId,                    // NEW: ID of item being recolored
          targetItemName                   // NEW: Name for better AI prompting
        }
      });

      if (response.error) {
        throw new Error(`Color variation error: ${response.error.message}`);
      }

      const data = response.data;
      const variationImageUrl = data?.data?.variationImageUrl;

      if (!data.success || !variationImageUrl) {
        throw new Error(data.error || 'Color variation failed');
      }

      const variationRecord = await this.saveVariationSnapshot(
        user.id,
        tryonResultId,
        'color',
        color,
        variationImageUrl,
        {
          colorHex: color,
          colorName: colorName ?? null,
          itemCategory: itemCategory ?? null,
          targetCategory: targetCategory ?? null,
          targetItemId: targetItemId ?? null,
          targetItemName: targetItemName ?? null,
        },
      );

      await this.updateTryOnImage(tryonResultId, variationImageUrl);

      // Fetch and return the updated try-on result
      const updatedResult = await this.getTryOnResult(tryonResultId);
      if (!updatedResult) {
        throw new Error('Failed to fetch updated try-on result after color variation');
      }

      console.log('✅ Color variation successful, returning updated result:', {
        resultId: updatedResult.id,
        hasImage: !!updatedResult.result_image_url,
        targetCategory
      });

      return updatedResult;

    } catch (error) {
      console.error('❌ Color variation failed:', error);
      return null;
    }
  }

  /**
   * Get user's avatars (excludes default models)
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
        // Allow rows where is_default_model is either false or null (legacy avatars)
        .or('is_default_model.eq.false,is_default_model.is.null')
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
  private async enrichResultsWithVariations(results: TryOnResult[]): Promise<TryOnResult[]> {
    if (!results.length) {
      return results;
    }

    const ids = results.map(result => result.id);
    const { data, error } = await supabase
      .from('virtual_tryon_variations')
      .select('*')
      .in('tryon_result_id', ids)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Failed to load try-on variations:', error);
      throw new Error(error.message);
    }

    const variationsByResult = new Map<string, TryOnVariation[]>();
    (data as TryOnVariation[]).forEach((variation) => {
      if (!variationsByResult.has(variation.tryon_result_id)) {
        variationsByResult.set(variation.tryon_result_id, []);
      }
      variationsByResult.get(variation.tryon_result_id)!.push(variation);
    });

    return results.map(result => ({
      ...result,
      variations: variationsByResult.get(result.id) ?? [],
    }));
  }

  private async getEnrichedTryOnResultsForUser(userId: string): Promise<TryOnResult[]> {
    const { data, error } = await supabase
      .from('virtual_tryon_results')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    const baseResults = (data || []) as TryOnResult[];
    await Promise.all(baseResults.map(result => this.ensureBaseVariation(userId, result)));
    return await this.enrichResultsWithVariations(baseResults);
  }

  private resolveSessionRootId(
    resultId: string,
    resultsById: Map<string, TryOnResult>,
  ): string {
    const visited = new Set<string>();
    let currentId = resultId;

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const currentResult = resultsById.get(currentId);
      const parentId = currentResult?.base_tryon_result_id;

      if (!parentId || !resultsById.has(parentId)) {
        return currentId;
      }

      currentId = parentId;
    }

    return resultId;
  }

  private extractResultClothingItems(result: TryOnResult): Record<string, any>[] {
    const clothingData = result.clothing_item_data;

    if (Array.isArray(clothingData)) {
      return clothingData.filter(Boolean);
    }

    if (clothingData && typeof clothingData === 'object') {
      if (Array.isArray((clothingData as any).items)) {
        return (clothingData as any).items.filter(Boolean);
      }
      return [clothingData as Record<string, any>];
    }

    return [];
  }

  private buildSessionStepLabel(result: TryOnResult, stepIndex: number): string {
    if (stepIndex === 0) {
      return 'Original look';
    }

    const clothingItems = this.extractResultClothingItems(result);
    const names = clothingItems
      .map((item) => item?.name || item?.title || item?.category || item?.categoryType)
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

    if (!names.length) {
      return `Look ${stepIndex + 1}`;
    }

    if (names.length === 1) {
      return names[0];
    }

    return `${names[0]} + ${names.length - 1} more`;
  }

  private buildProfileSessionResults(results: TryOnResult[]): TryOnResult[] {
    if (!results.length) {
      return [];
    }

    const resultsById = new Map(results.map((result) => [result.id, result]));
    const groups = new Map<string, TryOnResult[]>();

    results.forEach((result) => {
      const rootId = this.resolveSessionRootId(result.id, resultsById);
      const existingGroup = groups.get(rootId) ?? [];
      existingGroup.push(result);
      groups.set(rootId, existingGroup);
    });

    const groupedResults = Array.from(groups.entries()).map(([rootId, sessionResults]) => {
      const orderedSessionResults = [...sessionResults].sort(
        (left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime(),
      );
      const latestSessionResult = [...orderedSessionResults].sort(
        (left, right) => new Date(right.updated_at || right.created_at).getTime() - new Date(left.updated_at || left.created_at).getTime(),
      )[0];

      const profileGalleryVariations: TryOnVariation[] = [];

      orderedSessionResults.forEach((sessionResult, sessionIndex) => {
        const sessionVariations = [...(sessionResult.variations ?? [])].sort(
          (left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime(),
        );
        const baseVariation = sessionVariations.find((variation) => variation.variation_type === 'base');
        const sessionStepLabel = this.buildSessionStepLabel(sessionResult, sessionIndex);
        const sessionStepImageUrl = baseVariation?.image_url ?? sessionResult.result_image_url ?? null;

        if (sessionStepImageUrl) {
          profileGalleryVariations.push({
            id: `session-step-${sessionResult.id}`,
            user_id: sessionResult.user_id,
            tryon_result_id: rootId,
            variation_type: sessionIndex === 0 ? 'base' : 'look',
            variation_value: sessionStepLabel,
            image_url: sessionStepImageUrl,
            metadata: {
              ...(baseVariation?.metadata ?? {}),
              label: sessionStepLabel,
              isSessionStep: true,
              sessionStepIndex: sessionIndex + 1,
              sourceResultId: sessionResult.id,
              sourceVariationId: baseVariation?.id ?? null,
            },
            created_at: sessionResult.created_at,
          });
        }

        sessionVariations
          .filter((variation) => variation.variation_type !== 'base')
          .forEach((variation) => {
            profileGalleryVariations.push({
              ...variation,
              metadata: {
                ...(variation.metadata ?? {}),
                sourceResultId: sessionResult.id,
                sourceVariationId: variation.id,
                parentSessionStepLabel: sessionStepLabel,
              },
            });
          });
      });

      const deduplicatedGallery = profileGalleryVariations.filter((variation, index, allVariations) => {
        const duplicateIndex = allVariations.findIndex((candidate) => {
          const candidateSourceVariationId = candidate.metadata?.sourceVariationId ?? null;
          const variationSourceVariationId = variation.metadata?.sourceVariationId ?? null;
          return (
            candidate.image_url === variation.image_url &&
            candidate.variation_type === variation.variation_type &&
            candidate.variation_value === variation.variation_value &&
            candidate.metadata?.sourceResultId === variation.metadata?.sourceResultId &&
            candidateSourceVariationId === variationSourceVariationId
          );
        });

        return duplicateIndex === index;
      });

      return {
        ...latestSessionResult,
        id: rootId,
        session_root_result_id: rootId,
        session_result_ids: orderedSessionResults.map((result) => result.id),
        session_cover_result_id: latestSessionResult.id,
        result_image_url: latestSessionResult.result_image_url ?? deduplicatedGallery[deduplicatedGallery.length - 1]?.image_url,
        result_video_url: latestSessionResult.result_video_url,
        processing_status: latestSessionResult.processing_status,
        clothing_item_data: latestSessionResult.clothing_item_data,
        processing_metadata: {
          ...(latestSessionResult.processing_metadata ?? {}),
          session_root_result_id: rootId,
          session_result_ids: orderedSessionResults.map((result) => result.id),
          session_cover_result_id: latestSessionResult.id,
          session_size: orderedSessionResults.length,
        },
        profile_gallery_variations: deduplicatedGallery,
        created_at: latestSessionResult.created_at,
        updated_at: latestSessionResult.updated_at,
      } as TryOnResult;
    });

    return groupedResults.sort(
      (left, right) => new Date(right.updated_at || right.created_at).getTime() - new Date(left.updated_at || left.created_at).getTime(),
    );
  }

  async getTryOnResults(): Promise<TryOnResult[]> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      return await this.getEnrichedTryOnResultsForUser(user.id);
    } catch (error) {
      console.error('Failed to get try-on results:', error);
      return [];
    }
  }

  async getProfileTryOnResults(): Promise<TryOnResult[]> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const results = await this.getEnrichedTryOnResultsForUser(user.id);
      return this.buildProfileSessionResults(results);
    } catch (error) {
      console.error('Failed to get profile try-on results:', error);
      return [];
    }
  }

  async getProfileTryOnResult(sessionResultId: string): Promise<TryOnResult | null> {
    try {
      const results = await this.getProfileTryOnResults();
      return results.find((result) =>
        result.id === sessionResultId || result.session_result_ids?.includes(sessionResultId),
      ) ?? null;
    } catch (error) {
      console.error('Failed to get profile try-on result:', error);
      return null;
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

      if (!data) {
        return null;
      }

      try {
        await this.ensureBaseVariation(user.id, data as TryOnResult);
        const [enriched] = await this.enrichResultsWithVariations([data as TryOnResult]);
        return enriched;
      } catch (variationError) {
        console.error('Failed to enrich try-on result with variations:', variationError);
        return data as TryOnResult;
      }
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
  async deleteTryOnResult(tryonResultId: string): Promise<{ success: boolean; error?: string }> {
    try {
      console.log('🗑️ Starting deletion process for try-on result:', tryonResultId);

      const user = await getCurrentUser();
      if (!user) {
        const errorMsg = 'User not authenticated - cannot delete try-on result';
        console.error('❌ Delete failed:', errorMsg);
        return { success: false, error: errorMsg };
      }

      console.log('✅ User authenticated:', { userId: user.id, tryonResultId });

      // First, verify the record exists and belongs to this user
      const { data: existingRecord, error: fetchError } = await supabase
        .from('virtual_tryon_results')
        .select('id, user_id, created_at')
        .eq('id', tryonResultId)
        .single();

      if (fetchError) {
        console.error('❌ Error fetching record before deletion:', {
          code: fetchError.code,
          message: fetchError.message,
          details: fetchError.details,
          hint: fetchError.hint
        });
        return {
          success: false,
          error: `Cannot verify record: ${fetchError.message}`
        };
      }

      if (!existingRecord) {
        const errorMsg = 'Try-on result not found - may have been already deleted';
        console.warn('⚠️ Delete skipped:', errorMsg);
        return { success: true }; // Already deleted, consider it a success
      }

      if (existingRecord.user_id !== user.id) {
        const errorMsg = 'Permission denied - this try-on result belongs to a different user';
        console.error('❌ Delete failed:', {
          recordUserId: existingRecord.user_id,
          currentUserId: user.id,
          errorMsg
        });
        return { success: false, error: errorMsg };
      }

      console.log('✅ Record verified and belongs to user, proceeding with deletion');

      // Perform the deletion
      const { error: deleteError, count } = await supabase
        .from('virtual_tryon_results')
        .delete({ count: 'exact' })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (deleteError) {
        console.error('❌ Database deletion error:', {
          code: deleteError.code,
          message: deleteError.message,
          details: deleteError.details,
          hint: deleteError.hint,
          // Log RLS-specific errors
          isRLSError: deleteError.code === '42501' || deleteError.message?.includes('row-level security')
        });

        let userMessage = `Database error: ${deleteError.message}`;
        if (deleteError.code === '42501' || deleteError.message?.includes('row-level security')) {
          userMessage = 'Permission denied - RLS policy may be blocking deletion. Please contact support.';
          console.error('🚨 RLS POLICY BLOCKING DELETE - Check Supabase RLS policies for virtual_tryon_results table');
        }

        return { success: false, error: userMessage };
      }

      console.log('✅ Database deletion executed, affected rows:', count);

      // Verify the deletion by checking if record still exists
      const { data: verifyRecord, error: verifyError } = await supabase
        .from('virtual_tryon_results')
        .select('id')
        .eq('id', tryonResultId)
        .maybeSingle();

      if (verifyError) {
        console.error('❌ Error verifying deletion:', verifyError);
        // Deletion likely succeeded but verification failed
        console.warn('⚠️ Deletion may have succeeded but could not verify');
        return {
          success: true, // Assume success since delete() didn't error
        };
      }

      if (verifyRecord) {
        const errorMsg = 'Deletion failed - record still exists in database (possible RLS issue)';
        console.error('❌ Deletion verification failed:', {
          recordId: tryonResultId,
          stillExists: true,
          errorMsg
        });
        console.error('🚨 RECORD STILL EXISTS AFTER DELETE - Check Supabase RLS policies for virtual_tryon_results table');
        return { success: false, error: errorMsg };
      }

      console.log('✅ Deletion verified - record no longer exists in database');
      return { success: true };

    } catch (error: any) {
      const errorMsg = error?.message || 'Unknown error occurred during deletion';
      console.error('❌ Unexpected error in deleteTryOnResult:', {
        error: errorMsg,
        stack: error?.stack,
        tryonResultId
      });
      return { success: false, error: errorMsg };
    }
  }

  async deleteTryOnSession(sessionResultId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const results = await this.getEnrichedTryOnResultsForUser(user.id);
      const groupedResults = this.buildProfileSessionResults(results);
      const targetSession = groupedResults.find((result) =>
        result.id === sessionResultId || result.session_result_ids?.includes(sessionResultId),
      );

      if (!targetSession) {
        return { success: true };
      }

      const resultIdsToDelete = targetSession.session_result_ids?.length
        ? targetSession.session_result_ids
        : [targetSession.id];

      const { error: variationDeleteError } = await supabase
        .from('virtual_tryon_variations')
        .delete()
        .eq('user_id', user.id)
        .in('tryon_result_id', resultIdsToDelete);

      if (variationDeleteError) {
        console.error('Failed to delete try-on session variations:', variationDeleteError);
        throw new Error(variationDeleteError.message);
      }

      const { error: resultsDeleteError } = await supabase
        .from('virtual_tryon_results')
        .delete()
        .eq('user_id', user.id)
        .in('id', resultIdsToDelete);

      if (resultsDeleteError) {
        console.error('Failed to delete try-on session results:', resultsDeleteError);
        throw new Error(resultsDeleteError.message);
      }

      return { success: true };
    } catch (error: any) {
      const errorMessage = error?.message || 'Unknown error occurred during session deletion';
      console.error('Failed to delete try-on session:', {
        sessionResultId,
        error: errorMessage,
      });
      return { success: false, error: errorMessage };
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
  async generateVideoForResult(
    tryOnResultId: string,
    options: VideoGenerationOptions = {}
  ): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      const originalImageUrl = tryOnResult.result_image_url ?? null;
      const variationRecord = options.variationId
        ? tryOnResult.variations?.find(variation => variation.id === options.variationId) ?? null
        : null;

      const resolvedImageUrl = options.imageUrl
        ?? variationRecord?.image_url
        ?? tryOnResult.result_image_url
        ?? null;

      if (!resolvedImageUrl) {
        throw new Error('No image available for video generation');
      }

      const generationOptions: VideoGenerationOptions = {
        ...options,
        variationType: options.variationType ?? variationRecord?.variation_type,
        variationValue: options.variationValue ?? variationRecord?.variation_value ?? null,
        variationLabel: options.variationLabel ?? this.getVariationLabelFromRecord(variationRecord),
        imageUrl: resolvedImageUrl,
        originalImageUrl,
      };

      const targetGender = await this.deriveVideoTargetGender(user.id, tryOnResult);
      const sceneDescription = this.deriveSceneDescription(generationOptions, variationRecord, tryOnResult);
      const prompt = this.buildVideoPrompt({
        basePrompt: AIServiceConfig.PROMPTS.VIDEO_GENERATION,
        gender: targetGender,
        scene: sceneDescription,
        variationType: generationOptions.variationType ?? null,
        variationValue: generationOptions.variationValue ?? null,
      });

      generationOptions.targetGender = targetGender;
      generationOptions.sceneDescription = sceneDescription;
      generationOptions.prompt = prompt;

      console.log('🧠 Video prompt prepared:', {
        tryOnResultId,
        variationType: generationOptions.variationType ?? null,
        sceneDescription,
        targetGender,
        promptPreview: prompt ? `${prompt.substring(0, 120)}${prompt.length > 120 ? '...' : ''}` : null,
      });

      await this.updateVideoVariationMetadata(tryOnResultId, user.id, generationOptions, originalImageUrl);

      const videoProvider = (process.env.EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER || 'veo').toLowerCase();
      if (videoProvider === 'local') {
        if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIDEO_GENERATION) {
          return {
            success: false,
            message: 'Local video generation is disabled. Set EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER=veo or enable local video.',
            error: 'VIDEO_GENERATION_DISABLED'
          };
        }
        console.log('🎯 Using local video generation (fal.ai)');
        const response = await this.generateLocalVideoForResult(tryOnResultId, user, generationOptions);
        if (response.success && originalImageUrl && generationOptions.imageUrl && generationOptions.imageUrl !== originalImageUrl) {
          await this.restoreResultImage(tryOnResultId, originalImageUrl);
        }
        return response;
      }

      console.log('🎬 Using Google Veo video generation');
      const response = await this.generateVeoVideoForResult(tryOnResultId, user, generationOptions);
      if (response.success && originalImageUrl && generationOptions.imageUrl && generationOptions.imageUrl !== originalImageUrl) {
        await this.restoreResultImage(tryOnResultId, originalImageUrl);
      }
      return response;
    } catch (error) {
      console.error('Video generation failed:', error);
      return {
        success: false,
        message: 'Failed to start video generation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async updateVideoVariationMetadata(
    tryOnResultId: string,
    userId: string,
    options: VideoGenerationOptions,
    originalImageUrl?: string | null
  ): Promise<void> {
    try {
      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('processing_metadata')
        .eq('id', tryOnResultId)
        .eq('user_id', userId)
        .single();

      if (error) {
        throw new Error(error.message);
      }

      const existingMetadata = ((data?.processing_metadata as Record<string, any>) ?? {}) as Record<string, any>;
      const nextMetadata: Record<string, any> = {
        ...existingMetadata,
        video_variation_id: options.variationId ?? null,
        video_variation_type: options.variationId ? options.variationType ?? null : null,
        video_variation_value: options.variationId ? options.variationValue ?? null : null,
        video_variation_label: options.variationLabel ?? null,
        video_last_requested_at: new Date().toISOString(),
        video_prompt_used: options.prompt ?? null,
        video_scene_description: options.sceneDescription ?? null,
        video_target_gender: options.targetGender ?? null,
      };

      if (originalImageUrl) {
        nextMetadata.video_original_image_url = originalImageUrl;
      }

      if (options.imageUrl) {
        nextMetadata.video_variation_image_url = options.imageUrl;
      } else if (originalImageUrl) {
        nextMetadata.video_variation_image_url = originalImageUrl;
      }

      const { error: updateError } = await supabase
        .from('virtual_tryon_results')
        .update({
          processing_metadata: nextMetadata,
          updated_at: new Date().toISOString()
        })
        .eq('id', tryOnResultId)
        .eq('user_id', userId);

      if (updateError) {
        throw new Error(updateError.message);
      }
    } catch (error) {
      console.error('Failed to update video variation metadata:', error);
    }
  }

  private normalizeGender(gender: any): 'male' | 'female' | null {
    if (!gender) {
      return null;
    }

    const value = String(gender).trim().toLowerCase();

    if (!value) {
      return null;
    }

    if (value.includes('male') || value.includes('men')) {
      return 'male';
    }

    if (value.includes('female') || value.includes('women')) {
      return 'female';
    }

    return null;
  }

  private async deriveVideoTargetGender(userId: string, result: TryOnResult): Promise<'male' | 'female' | null> {
    try {
      const metadata = (result.processing_metadata ?? {}) as Record<string, any>;

      const candidateValues: any[] = [
        metadata?.avatarUsed?.gender,
        metadata?.avatarUsed?.detectedGender,
        metadata?.avatarUsed?.metadata?.gender,
        metadata?.avatarUsed?.enhancement_metadata?.gender,
        metadata?.avatarUsed?.enhancement_metadata?.detectedGender,
        metadata?.avatar_gender,
        metadata?.gender,
        result.model_metadata?.gender,
      ];

      const clothingData = result.clothing_item_data as Record<string, any> | Record<string, any>[] | undefined;
      const clothingItemsArray = Array.isArray(clothingData)
        ? clothingData
        : Array.isArray(clothingData?.items)
          ? clothingData?.items
          : [];

      if (Array.isArray(clothingItemsArray)) {
        clothingItemsArray.forEach((item) => {
          if (!item) return;
          candidateValues.push(item.gender, item.genderTarget, item.targetGender);
        });
      }

      for (const candidate of candidateValues) {
        const normalized = this.normalizeGender(candidate);
        if (normalized) {
          return normalized;
        }
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('gender')
        .eq('id', userId)
        .single();

      const normalizedProfileGender = this.normalizeGender(profile?.gender);
      if (normalizedProfileGender) {
        return normalizedProfileGender;
      }
    } catch (error) {
      console.warn('⚠️ Unable to derive target gender for video prompt:', error);
    }

    return null;
  }

  private deriveSceneDescription(
    options: VideoGenerationOptions,
    variationRecord: TryOnVariation | null,
    tryOnResult: TryOnResult
  ): string | null {
    if (options.variationType === 'scene') {
      const variationMetadata = (variationRecord?.metadata ?? {}) as Record<string, any>;
      const candidates = [
        variationMetadata?.scene,
        variationRecord?.variation_value,
        options.variationValue,
        options.variationLabel ? options.variationLabel.replace(/^Scene:\s*/i, '').trim() : null,
      ];

      for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim().length > 0) {
          return candidate.trim();
        }
      }
    }

    const baseMetadata = (tryOnResult.processing_metadata ?? {}) as Record<string, any>;
    const fallbackCandidates = [
      baseMetadata?.scene,
      baseMetadata?.scene_description,
      baseMetadata?.sceneDescription,
      baseMetadata?.selectedScene,
    ];

    for (const candidate of fallbackCandidates) {
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }

    return null;
  }

  private buildVideoPrompt(params: {
    basePrompt?: string;
    gender?: 'male' | 'female' | 'unisex' | null;
    scene?: string | null;
    variationType?: TryOnVariation['variation_type'] | null;
    variationValue?: string | null;
  }): string {
    const { basePrompt, gender, scene, variationType, variationValue } = params;

    const normalizedBasePrompt = basePrompt?.replace(/\s+/g, ' ').trim() ?? '';

    const sceneProfiles: Record<string, {
      matchers: string[];
      setting: string[];
      motion: string[];
      camera: string[];
      lighting: string[];
    }> = {
      urban: {
        matchers: ['street', 'city', 'urban', 'downtown', 'rooftop', 'alley'],
        setting: [
          'Scene: vibrant city street with architectural depth and reflective storefronts.',
          'Scene: polished downtown block with textured concrete and urban furnishings.',
          'Scene: cinematic rooftop skyline backdrop with night-time glow.'
        ],
        motion: [
          'Movement direction: purposeful walk cycles, subtle turns, and 360 reveals that feel editorial.',
          'Movement direction: confident striding with dynamic shoulder turns highlighting the outfit details.',
          'Movement direction: elevated street-style pacing with controlled pivots and pauses to showcase tailoring.'
        ],
        camera: [
          'Camera style: tracking shots with slow push-ins, low-angle accents, and parallax from passing lights.',
          'Camera style: steady gimbal sweep with hero close-ups and midshots, gentle dolly-outs for reveals.',
          'Camera style: high-contrast fashion film angles with selective focus and architectural framing.'
        ],
        lighting: [
          'Lighting: neon skyline rim light balanced by soft key illumination keeping the model crisp.',
          'Lighting: moody sodium streetlights with reflective highlights on fabric texture.',
          'Lighting: golden-hour reflections across glass and steel while maintaining accurate outfit color.'
        ]
      },
      studio: {
        matchers: ['studio', 'set', 'backdrop', 'white cyclorama', 'soundstage'],
        setting: [
          'Scene: minimal editorial studio with seamless backdrop and refined staging blocks.',
          'Scene: high-end fashion soundstage with layered backdrop panels and sculptural props.',
          'Scene: monochrome cyclorama with art-directed set pieces matching the garment palette.'
        ],
        motion: [
          'Movement direction: slow, deliberate rotations with stylized poses between beats.',
          'Movement direction: controlled model turns, gentle walks, and pauses focused on drape.',
          'Movement direction: fluid runway pacing with expressive arm and shoulder language.'
        ],
        camera: [
          'Camera style: crisp tripod shots mixed with smooth slider reveals and macro fabric inserts.',
          'Camera style: 50mm hero framing with alternating close, medium, and full-body coverage.',
          'Camera style: editorial zooms and focus pulls that track key outfit details.'
        ],
        lighting: [
          'Lighting: softbox key with edge rim lights to sculpt silhouette and garment texture.',
          'Lighting: fashion light setup with beauty dish highlights and minimal shadow spill.',
          'Lighting: balanced three-point lighting tuned for accurate color reproduction.'
        ]
      },
      runway: {
        matchers: ['runway', 'catwalk', 'fashion week', 'presentation'],
        setting: [
          'Scene: glossy runway catwalk with branding backdrop and audience light spill.',
          'Scene: high-fashion presentation space with mirrored flooring and spotlight accents.',
          'Scene: luxury runway set with elevated platform and LED wall ambience.'
        ],
        motion: [
          'Movement direction: strong runway stride, decisive turns, and over-the-shoulder poses.',
          'Movement direction: commanding walk cycle with half-turns and deliberate garment showcases.',
          'Movement direction: couture presentation pacing with photo-call holds at end of runway.'
        ],
        camera: [
          'Camera style: follow-cam tracking paired with elevated crane sweeps for dramatics.',
          'Camera style: centerline dolly complemented by side-angle detail captures.',
          'Camera style: alternating full-length tracking shots and tight detail cutaways.'
        ],
        lighting: [
          'Lighting: runway spotlight grid with crisp highlights and dramatic shadow falloff.',
          'Lighting: editorial catwalk lighting with glints on metallic surfaces.',
          'Lighting: synchronized runway light cues that intensify on finale pose.'
        ]
      },
      nature: {
        matchers: ['beach', 'park', 'garden', 'forest', 'outdoor', 'nature', 'sunset', 'desert'],
        setting: [
          'Scene: cinematic outdoor location tuned to natural textures and horizon depth.',
          'Scene: open-air landscape with organic elements complementing the outfit palette.',
          'Scene: golden-hour environment with soft foliage bokeh and textured ground plane.'
        ],
        motion: [
          'Movement direction: relaxed strolling with gentle turns that respond to the landscape.',
          'Movement direction: breezy, fluid gestures with light pivots emphasizing fabric flow.',
          'Movement direction: graceful walking arcs incorporating pauses to engage with scenery.'
        ],
        camera: [
          'Camera style: handheld glide with wide-to-medium lensing and sun-kissed lens flare.',
          'Camera style: stabilized gimbal tracking with sweeping horizon reveals.',
          'Camera style: drone-inspired slow arcs mixed with intimate close fabric details.'
        ],
        lighting: [
          'Lighting: natural sunlight balanced with subtle bounce to preserve skin tones.',
          'Lighting: warm dusk glow with enhanced contrast on silhouette and garment texture.',
          'Lighting: diffused daylight with soft fill that keeps the outfit color-accurate.'
        ]
      }
    };

    const genderDescriptors: Record<'male' | 'female' | 'unisex', string[]> = {
      male: [
        'Confident male fashion model showcasing tailored structure with deliberate, polished movement.',
        'Modern male muse highlighting sharp tailoring with powerful, camera-aware posture.',
        'Editorial male figure presenting refined styling through controlled, assertive motion.'
      ],
      female: [
        'Elegant female fashion model moving with fluid confidence and couture poise.',
        'Chic female muse delivering graceful, runway-inspired pacing with expressive presence.',
        'High-fashion female figure exhibiting sculptural poses and flowing movement to celebrate the outfit.'
      ],
      unisex: [
        'Stylish fashion model conveying elevated confidence with editorial movement and charisma.',
        'Contemporary model figure showcasing the outfit through immersive, fashion-film motion.',
        'Runway-ready model presenting the look with balanced strength and grace in every frame.'
      ]
    };

    const hashString = (input: string): number => {
      let hash = 0;
      for (let i = 0; i < input.length; i += 1) {
        hash = (hash << 5) - hash + input.charCodeAt(i);
        hash |= 0;
      }
      return Math.abs(hash);
    };

    const pickDeterministic = <T>(items: T[], seed: string, fallbackIndex = 0): T | null => {
      if (!items.length) {
        return null;
      }
      const index = hashString(`${seed}:${items.length}`) % items.length;
      return items[index ?? fallbackIndex] ?? items[fallbackIndex];
    };

    const normalizedScene = scene?.toLowerCase() ?? '';
    const sceneKey = Object.keys(sceneProfiles).find((key) =>
      sceneProfiles[key].matchers.some((matcher) => normalizedScene.includes(matcher))
    ) ?? 'studio';

    const sceneProfile = sceneProfiles[sceneKey];
    const seed = `${normalizedScene}|${variationType ?? 'base'}|${variationValue ?? ''}|${gender ?? 'neutral'}`;

    const resolvedGenderKey: 'male' | 'female' | 'unisex' = gender === 'male' || gender === 'female' ? gender : 'unisex';
    const modelDescriptor = pickDeterministic(genderDescriptors[resolvedGenderKey], seed) ?? genderDescriptors.unisex[0];

    const sceneDescriptor = scene
      ? pickDeterministic(sceneProfile.setting, seed) ?? `Scene: ${scene}.`
      : pickDeterministic(sceneProfiles.studio.setting, seed) ?? 'Scene: editorial studio environment.';

    const motionDescriptor = pickDeterministic(sceneProfile.motion, `${seed}:motion`) ??
      'Movement direction: confident runway pacing with controlled turns and reveals.';

    const cameraDescriptor = pickDeterministic(sceneProfile.camera, `${seed}:camera`) ??
      'Camera style: cinematic tracking shots with alternating close, medium, and full-body coverage.';

    const lightingDescriptor = pickDeterministic(sceneProfile.lighting, `${seed}:lighting`) ??
      'Lighting: balanced fashion lighting that preserves accurate color and texture.';

    let variationDescriptor: string | null = null;
    if (variationType === 'color' && variationValue) {
      variationDescriptor = `Color direction: emphasize the ${variationValue} palette with lighting that keeps the hue saturated and true-to-life.`;
    } else if (variationType === 'pose' && variationValue) {
      variationDescriptor = `Pose direction: incorporate ${variationValue.toLowerCase()} inspired gestures while maintaining runway-ready control.`;
    } else if (variationType === 'scene' && variationValue) {
      variationDescriptor = `Scene nuance: weave in storytelling elements that align with "${variationValue}".`;
    }

    const fidelityDescriptor = 'Technical note: preserve the model\'s exact facial features, hairstyle, body proportions, and outfit tailoring with photoreal precision. Capture fabric detail, texture, and motion in native 4K.';

    const creativeDescriptor = normalizedBasePrompt.length
      ? `Creative direction: ${normalizedBasePrompt}`
      : null;

    return [
      modelDescriptor,
      sceneDescriptor,
      motionDescriptor,
      cameraDescriptor,
      lightingDescriptor,
      variationDescriptor,
      creativeDescriptor,
      fidelityDescriptor
    ]
      .filter(Boolean)
      .join(' ');
  }

  private getVariationLabelFromRecord(variation?: TryOnVariation | null): string | null {
    if (!variation) {
      return null;
    }

    const metadata = variation.metadata ?? {};

    switch (variation.variation_type) {
      case 'pose':
        return variation.variation_value ?? 'Pose variation';
      case 'scene':
        return variation.variation_value ?? 'Scene variation';
      case 'color':
        if (metadata && typeof metadata === 'object' && 'colorName' in metadata && metadata.colorName) {
          return metadata.colorName as string;
        }
        return variation.variation_value ?? 'Color variation';
      default:
        return 'Original look';
    }
  }

  private async restoreResultImage(tryOnResultId: string, imageUrl: string): Promise<void> {
    try {
      await this.updateTryOnImage(tryOnResultId, imageUrl);
    } catch (error) {
      console.error('Failed to restore original try-on image after video generation:', error);
    }
  }

  /**
   * Generate video using local AI service
   */
  private async generateLocalVideoForResult(
    tryOnResultId: string,
    user: any,
    options: VideoGenerationOptions
  ): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      // Get the existing try-on result
      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      const targetImageUrl = options.imageUrl ?? tryOnResult.result_image_url;

      if (!targetImageUrl) {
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
        imageUrl: targetImageUrl.substring(0, 50) + '...',
        variationId: options.variationId ?? null,
        variationType: options.variationType ?? null,
        targetGender: options.targetGender ?? null,
        scene: options.sceneDescription ?? null,
        promptPreview: options.prompt ? `${options.prompt.substring(0, 80)}${options.prompt.length > 80 ? '...' : ''}` : null,
      });

      const videoRequest = {
        userId: user.id,
        tryOnResultId: tryOnResultId,
        imageUrl: targetImageUrl,
        originalImageUrl: options.originalImageUrl ?? tryOnResult.result_image_url ?? null,
        duration: 5,
        qualityLevel: 'high' as const,
        motionType: 'fashion_show' as const,
        prompt: options.prompt ?? undefined,
        metadata: {
          originalTryOnResult: tryOnResult.id,
          videoVariationId: options.variationId ?? null,
          videoVariationType: options.variationType ?? null,
          videoVariationValue: options.variationValue ?? null,
          originalImageUrl: options.originalImageUrl ?? tryOnResult.result_image_url ?? null,
          videoPrompt: options.prompt ?? null,
          videoSceneDescription: options.sceneDescription ?? null,
          videoTargetGender: options.targetGender ?? null,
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
   * Generate video using Supabase Edge Function + Google Veo
   */
  private async generateVeoVideoForResult(
    tryOnResultId: string,
    user: any,
    options: VideoGenerationOptions
  ): Promise<{ success: boolean; message: string; error?: string }> {
    try {
      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      const targetImageUrl = options.imageUrl ?? tryOnResult.result_image_url;
      if (!targetImageUrl) {
        throw new Error('No image available for video generation');
      }

      if (tryOnResult.result_video_url) {
        return {
          success: false,
          message: 'Video already exists for this try-on result',
          error: 'VIDEO_ALREADY_EXISTS'
        };
      }

      const { data, error } = await supabase.functions.invoke('veo-video-generation', {
        body: {
          action: 'start',
          tryOnResultId,
          imageUrl: targetImageUrl,
          prompt: options.prompt ?? AIServiceConfig.PROMPTS.VIDEO_GENERATION,
          aspectRatio: '9:16',
          durationSeconds: '8',
        },
      });

      if (error) {
        let parsedErrorMessage = error.message;
        const errorContext = error.context as { text?: () => Promise<string> } | undefined;
        if (errorContext && typeof errorContext.text === 'function') {
          try {
            const rawBody = await errorContext.text();
            const parsed = JSON.parse(rawBody) as { error?: string };
            if (parsed?.error) {
              parsedErrorMessage = parsed.error;
            }
          } catch {
            // ignore parse errors
          }
        }
        throw new Error(parsedErrorMessage || 'Veo video generation failed');
      }

      if (!data?.success) {
        const errMsg = data?.error || 'Veo video generation failed';
        const details = data?.details;
        const fullMsg = typeof details === 'string' ? `${errMsg} (${details})` : errMsg;
        throw new Error(fullMsg);
      }

      return {
        success: true,
        message: 'Video generation started — polling for completion',
      };
    } catch (error) {
      console.error('❌ Veo video generation failed:', error);
      return {
        success: false,
        message: 'Failed to start Veo video generation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Poll for video generation completion.
   * For Veo jobs this also triggers the edge function's 'check' action on each
   * tick so the server-side pipeline (download / upload / persist) is driven
   * by the client's poll cadence rather than a long-running request.
   */
  async pollVideoGeneration(tryOnResultId: string, maxAttempts: number = 60): Promise<TryOnResult | null> {
    let attempts = 0;
    
    console.log(`🔄 Starting video generation polling for ${tryOnResultId} (max ${maxAttempts} attempts)`);
    
    while (attempts < maxAttempts) {
      const result = await this.getTryOnResult(tryOnResultId);
      
      if (result) {
        const metadata = (result.processing_metadata ?? {}) as Record<string, any>;
        const originalImageUrl = metadata?.video_original_image_url ?? null;
        const videoVariationId = metadata?.video_variation_id ?? null;
        const isVeoJob = metadata?.video_provider === 'google_veo';

        if (videoVariationId && originalImageUrl && result.result_image_url && result.result_image_url !== originalImageUrl) {
          await this.restoreResultImage(tryOnResultId, originalImageUrl);
          result.result_image_url = originalImageUrl;
        }

        console.log(`📊 Polling attempt ${attempts + 1}/${maxAttempts}:`, {
          hasResult: !!result,
          status: result.processing_status,
          hasVideo: !!result.result_video_url,
          hasImage: !!result.result_image_url,
          videoVariationId,
          isVeoJob,
        });

        if (result.result_video_url || result.processing_status === 'failed') {
          console.log('✅ Video generation completed or failed:', {
            status: result.processing_status,
            hasVideo: !!result.result_video_url,
            errorMessage: result.error_message
          });
          return result;
        }

        // For Veo jobs, call the 'check' action to advance the pipeline server-side
        if (isVeoJob && metadata?.veo_operation_name) {
          try {
            const { data } = await supabase.functions.invoke('veo-video-generation', {
              body: { action: 'check', tryOnResultId },
            });
            if (data?.data?.status === 'completed' || data?.data?.status === 'failed') {
              const freshResult = await this.getTryOnResult(tryOnResultId);
              if (freshResult) return freshResult;
            }
          } catch (checkErr) {
            console.warn('Veo check call failed (will retry):', checkErr);
          }
        }
      } else {
        console.log(`📊 Polling attempt ${attempts + 1}/${maxAttempts}: no result yet`);
      }

      await new Promise(resolve => setTimeout(resolve, 5000));
      attempts++;
    }
    
    console.log('⏰ Video generation polling timed out after', maxAttempts, 'attempts');
    return null;
  }

  /**
   * Update stored image URL for a try-on result
   */
  async updateTryOnImage(tryonResultId: string, imageUrl: string): Promise<void> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { error } = await supabase
        .from('virtual_tryon_results')
        .update({
          result_image_url: imageUrl,
          updated_at: new Date().toISOString(),
          supports_variations: true
        })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) {
        throw new Error(error.message);
      }
    } catch (error) {
      console.error('Failed to update try-on image URL:', error);
    }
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
