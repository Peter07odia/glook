import { supabase } from '../lib/supabase';
import { getCurrentUser } from '../lib/supabase';
import { getPoseLabel, POSE_PROMPT_DESCRIPTIONS } from '../constants/poses';
import { waitForVideoForeground } from './videoGenerationLifecycle';
import {
  SUBSCRIPTION_TIERS,
  getTierIntroTryOnCredits,
  SubscriptionTierKey,
} from '../constants/subscriptions';
import { internalTestEntitlementService } from './internalTestEntitlementService';
import type { GarmentPreparationRequest, PreparedGarmentAsset } from './garmentPreparationModel';
import {
  buildVideoCheckRequest,
  buildVideoStartRequest,
  getSourceVideoUrl,
  hasPendingVeoOperation,
  isPendingVideoForOtherVariation,
  parseVideoGenerationStartMetadata,
  type VideoGenerationRecovery,
  type VideoGenerationStartMetadata,
  type VideoStartRecovery,
  VIDEO_POLL_MAX_ATTEMPTS,
} from './videoGenerationRequest';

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

// A pose/scene/color change takes ~20-40s. If the connection drops (iOS
// suspends a backgrounded app), keep checking for the server-saved result.
export const VARIATION_RECOVERY_TIMEOUT_MS = 150_000;
export const VARIATION_RECOVERY_INTERVAL_MS = 3_000;

export const createVariationRequestId = (): string =>
  `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;

// A dropped connection (no HTTP response at all), as opposed to the server
// answering with an error status.
export function isConnectionDropError(error: unknown): boolean {
  if (!error) return false;
  const candidate = error as { name?: string; message?: string; context?: { status?: number } };
  if (typeof candidate.context?.status === 'number') return false;
  if (candidate.name === 'FunctionsFetchError') return true;
  return /failed to send a request|network request failed|network error|the network connection was lost|request timed out|aborted|load failed/i
    .test(candidate.message || '');
}

// Types for virtual try-on service
export interface AvatarCreationRequest {
  imageUri?: string; // React Native file URI (front view; uploaded to Storage)
  sideImageUri?: string; // optional side view
  backImageUri?: string; // optional back view
  faceImageUri?: string; // optional close-up face selfie (primary face reference)
  userPhotoBase64?: string;
  userPhotoUrl?: string;
  avatarType?: 'custom' | 'generic';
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
  categoryType?: 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'shoes' | 'accessories';
  accessoryType?: string;
  inputSource?: 'flat_lay' | 'original';
  /**
   * Optional on-model fit reference (the original product/on-model photo) sent
   * alongside the primary flat-lay image. Used by Gemini ONLY as a drape/length/
   * silhouette hint — never as identity/pose. Gated client-side to clean
   * on-model originals that differ from the flat-lay.
   */
  referenceImageUrl?: string | null;
  referenceRole?: 'fit_reference' | null;
  /** Up to two more product photos of this garment (back, side, detail); construction detail only. */
  detailImageUrls?: string[];
  inputDimensions?: {
    width?: number;
    height?: number;
    ratio?: number;
  };
  preparedAsset?: PreparedGarmentAsset;
  preparationRequest?: GarmentPreparationRequest;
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
  qualityMode?: 'fast' | 'high_quality';
  tryOnMode?: 'single' | 'outfit'; // single item or complete outfit
  /**
   * Optional pose to bake into the initial try-on result (e.g. a gender-based
   * default like the crossed-leg pose for female users). When provided, the
   * generated result is posed accordingly instead of preserving the avatar's
   * original stance. Plain-text description read by the image model.
   */
  poseDirective?: string | null;
}

export interface VirtualTryOnResponse {
  success: boolean;
  message: string;
  tryonResultId?: string;
  executionId?: string;
  processingStatus?: 'processing' | 'completed' | 'failed';
  background?: boolean;
  processingStrategy?: 'single_pass' | 'three_item_two_pass';
  passCount?: number;
  passValidationSummary?: Array<Record<string, any>>;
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
  /** This variation's own video (each variation can have one). */
  video_url?: string | null;
  video_storage_path?: string | null;
  video_preset_id?: string | null;
  video_completed_at?: string | null;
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
  signal?: AbortSignal;
  variationId?: string | null;
  variationType?: TryOnVariation['variation_type'];
  variationValue?: string | null;
  variationLabel?: string | null;
  imageUrl?: string | null;
  /** Make a new video even though this look already has one. */
  forceNew?: boolean;
}

export interface VideoGenerationStartResult extends VideoGenerationStartMetadata {
  success: boolean;
  message: string;
  error?: string;
  startRecovery?: VideoStartRecovery;
}

export interface VideoGenerationPollingOptions {
  maxAttempts?: number;
  recovery?: VideoGenerationRecovery;
  signal?: AbortSignal;
  startRecovery?: VideoStartRecovery;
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

const TRY_ON_RESULT_POLL_INTERVAL_MS = 1000;
const VIDEO_POLL_INTERVAL_MS = 5000;

const waitForVideoPollInterval = (signal?: AbortSignal): Promise<boolean> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (completed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      resolve(completed);
    };
    const onAbort = () => finish(false);
    const timeout = setTimeout(() => finish(true), VIDEO_POLL_INTERVAL_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

class VirtualTryOnService {
  /**
   * Create a user avatar using the server-managed avatar provider
   */
  async createAvatar(request: AvatarCreationRequest): Promise<AvatarCreationResponse> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      console.log('🎨 Using server-managed image generation for avatar creation');
      return this.createServerAvatar(request, user);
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
   * Create avatar using the existing Edge Function and server-managed model selection
   */
  private async createServerAvatar(request: AvatarCreationRequest, user: any): Promise<AvatarCreationResponse> {
    try {
      console.log('🎨 Starting avatar creation');

      let photoUrl = request.userPhotoUrl;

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

      const uploadOptionalView = async (uri?: string, label?: string): Promise<string | undefined> => {
        if (!uri) return undefined;
        try {
          const resp = await fetch(uri);
          if (!resp.ok) throw new Error(`read ${resp.status}`);
          const buf = await resp.arrayBuffer();
          const path = `${user.id}/avatars/avatar-${label}-${user.id}-${Date.now()}.jpg`;
          const { error } = await supabase.storage.from('avatars').upload(path, buf, {
            contentType: 'image/jpeg',
            upsert: true,
          });
          if (error) throw new Error(error.message);
          return supabase.storage.from('avatars').getPublicUrl(path).data?.publicUrl;
        } catch (e) {
          console.warn(`⚠️ Optional ${label} view upload failed, proceeding without it:`, e);
          return undefined;
        }
      };
      const sidePhotoUrl = await uploadOptionalView(request.sideImageUri, 'side');
      const backPhotoUrl = await uploadOptionalView(request.backImageUri, 'back');
      const facePhotoUrl = await uploadOptionalView(request.faceImageUri, 'face');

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
            sidePhotoUrl,
            backPhotoUrl,
            facePhotoUrl,
          })
        }
      );

      console.log('📊 Avatar response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Avatar Edge Function error response:', errorText);
        throw new Error(`Avatar creation failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json();
      const resultData = data?.data ?? {};

      if (!data.success) {
        const errorMessage = data.error || resultData.error || 'Avatar creation failed';
        console.error('❌ Avatar provider returned success=false:', errorMessage);
        throw new Error(errorMessage);
      }

      const avatarId = resultData.avatarId || data.avatarId;
      const avatarUrl = resultData.avatarUrl || data.avatarUrl;
      const processingTime = resultData.processingTime || data.processingTime || 0;

      console.log('✅ Avatar creation completed:', avatarId);

      return {
        success: true,
        message: 'Avatar created successfully',
        avatarId,
        avatarUrl,
        processingTime
      };

    } catch (error) {
      console.error('❌ Avatar creation failed:', error);
      throw error;
    }
  }

  /**
   * Categorize clothing items by type
   */
  private categorizeClothingItems(items: ClothingItem[]): {
    outfit_set: ClothingItem[];
    tops: ClothingItem[];
    bottoms: ClothingItem[];
    outerwear: ClothingItem[];
    dresses: ClothingItem[];
    shoes: ClothingItem[];
    accessories: ClothingItem[];
  } {
    const categorized = {
      outfit_set: [] as ClothingItem[],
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
  private inferCategoryType(category: string): 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'shoes' | 'accessories' {
    const categoryLower = category.toLowerCase();

    if (categoryLower.includes('outfit_set') || categoryLower === 'set') {
      return 'outfit_set';
    } else if (categoryLower.includes('top') || categoryLower.includes('shirt') || categoryLower.includes('blouse')) {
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
      return 'shoes';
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

    if (categorized.outfit_set.length > 0) {
      const nonSupplementalItems = items.filter((item) => {
        const categoryType = item.categoryType || this.inferCategoryType(item.category);
        // A coat or jacket is layered over a set (server LAYER_ORDER: outfit_set -> outerwear).
        return !['outfit_set', 'outerwear', 'shoes', 'accessories'].includes(categoryType);
      });

      if (categorized.outfit_set.length > 1 || nonSupplementalItems.length > 0) {
        return {
          valid: false,
          message: 'A coordinated set can only be combined with a coat or jacket, shoes or accessories'
        };
      }
    }
    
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

    // A combined set is already fully layered; otherwise apply normal garment order.
    orderedItems.push(...categorized.outfit_set);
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

      if (await internalTestEntitlementService.hasUnlimitedGenerationAccess(userId)) {
        return {
          hasCredits: true,
          message: 'Unlimited internal test access',
          remainingCredits: Number.POSITIVE_INFINITY,
          tier: 'pro',
        };
      }

      const subscriptionTier: SubscriptionTierKey =
        profile?.subscription_tier === 'pro' ? 'pro' : 'free';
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
        const upgradeMessage = subscriptionTier === 'free'
          ? 'Upgrade to Glook Pro ($19.99/mo or $99.99/yr) for 50 try-ons per month, plus variations and AI videos.'
          : 'Your monthly try-ons are exhausted. Grab a Power Pack ($8.99 for 25 try-ons) or wait for next month’s reset.';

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

      console.log('👗 Using Gemini for virtual try-on (model decided by edge function)');
      return this.startGeminiVirtualTryOn(request, user);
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
        // Surface what the EDGE FUNCTION actually recorded per garment, so we can
        // confirm whether the dual-reference fit image was attached server-side.
        const garmentInputs = Array.isArray(metadata.garment_inputs)
          ? metadata.garment_inputs.map((g: any) => ({
              name: g?.name ?? null,
              category: g?.category ?? null,
              source: g?.source ?? null,
              referenceRole: g?.referenceRole ?? null,
              hasReferenceImage: g?.hasReferenceImage ?? false,
            }))
          : null;
        return {
          id: entry.id,
          avatarId: entry.avatar_id,
          createdAt: entry.created_at,
          baseFrame,
          identityLock,
          garmentInputs
        };
      });

      console.log('🧪 Recent try-on snapshots (pre-request):', snapshots);
      // Flatten garment inputs to a string so React Native's logger doesn't
      // collapse the nested objects to "[Object]" and hide hasReferenceImage.
      console.log(
        '🧵 [recorded garment inputs]',
        JSON.stringify(snapshots.map((s: any) => ({ id: s.id, g: s.garmentInputs })), null, 2),
      );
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
          qualityMode: request.qualityMode ?? 'fast',
          poseDirective: request.poseDirective ?? null,
          requestMetadata: request.debugMetadata ?? null,
          clothingItems: preparedItems.map(item => {
            // Normalize category to match edge function expectations
            const categoryType = item.categoryType || this.inferCategoryType(item.category);
            let normalizedCategory: 'outfit_set' | 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag';

            if (categoryType === 'outfit_set') {
              normalizedCategory = 'outfit_set';
            } else if (categoryType === 'tops') {
              normalizedCategory = 'top';
            } else if (categoryType === 'bottoms') {
              normalizedCategory = 'bottom';
            } else if (categoryType === 'dresses') {
              normalizedCategory = 'dress';
            } else if (categoryType === 'outerwear') {
              normalizedCategory = 'outerwear';
            } else if (categoryType === 'shoes') {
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
              accessoryType: item.accessoryType || null,
              name: item.name,
              inputSource: item.inputSource || 'original',
              inputDimensions: item.inputDimensions || null,
              preparedAsset: item.preparedAsset || null,
              preparationRequest: item.preparationRequest || null,
              referenceImageUrl: item.referenceImageUrl || null,
              referenceRole: item.referenceImageUrl ? (item.referenceRole || 'fit_reference') : null,
              detailImageUrls: Array.isArray(item.detailImageUrls) ? item.detailImageUrls.slice(0, 2) : [],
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
          normalizedMessage.includes('prohibited_content') ||
          // Gemini emits "Generation stopped: <finishReason>" where finishReason
          // is one of IMAGE_SAFETY, SAFETY, PROHIBITED_CONTENT, BLOCKLIST,
          // RECITATION, SPII when the prompt or image fails policy.
          // See supabase/functions/gemini-virtual-tryon/tryon-helpers.ts:290.
          normalizedMessage.includes('generation stopped') ||
          normalizedMessage.includes('image_safety') ||
          normalizedMessage.includes('blocklist') ||
          normalizedMessage.includes('recitation') ||
          /\bsafety\b/.test(normalizedMessage)
        ) {
          throw new TryOnServiceError(
            "This clothing item can't be used for virtual try-on.",
            'GEMINI_CONTENT_BLOCKED',
            422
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
        processingStatus: result.data?.processingStatus,
        background: result.data?.background,
        processingStrategy: result.data?.processingStrategy,
        passCount: result.data?.passCount,
        passValidationSummary: result.data?.passValidationSummary
      };

    } catch (error) {
      if (
        error instanceof TryOnServiceError &&
        error.code === 'GEMINI_CONTENT_BLOCKED'
      ) {
        console.warn('Try-on blocked for clothing item safety:', error.code);
      } else {
        console.error('❌ Gemini virtual try-on failed:', error);
      }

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

  /**
   * Convert a Supabase Functions invoke error from a variation call into a
   * user-facing TryOnServiceError.
   *
   * supabase.functions.invoke() collapses every non-2xx response into the
   * opaque message "Edge Function returned a non-2xx status code" and stashes
   * the real HTTP response on error.context. We read that body to recover the
   * server's { error, code, status, message } and map it to an actionable
   * message (upgrade prompt for 402, re-run prompt for an unavailable source
   * image, etc.) instead of surfacing the generic string.
   */
  private async resolveVariationError(
    invokeError: any,
    variationLabel: string,
  ): Promise<TryOnServiceError> {
    let serverMessage: string | undefined;
    let serverUserMessage: string | undefined;
    let code: string | undefined;
    let status: number | undefined;

    const context = invokeError?.context as
      | { status?: number; text?: () => Promise<string> }
      | undefined;
    status = context?.status;

    if (context && typeof context.text === 'function') {
      try {
        const body = await context.text();
        const parsed = JSON.parse(body);
        serverMessage = parsed?.error;
        serverUserMessage = parsed?.message;
        code = parsed?.code;
        status = parsed?.status ?? status;
      } catch (readErr) {
        console.warn('⚠️ Could not parse variation error body:', readErr);
      }
    }

    const haystack = `${serverMessage || ''} ${code || ''}`.toLowerCase();

    // Source image expired / 404 / not an image — prompt the user to re-run.
    if (
      status === 422 ||
      code === 'SOURCE_IMAGE_UNAVAILABLE' ||
      haystack.includes('source_image')
    ) {
      return new TryOnServiceError(
        'The source image is no longer available. Please re-run the try-on, then change the look again.',
        'SOURCE_IMAGE_UNAVAILABLE',
        422,
      );
    }

    // Variation credits exhausted / not a Pro plan — surface the upgrade prompt.
    if (
      status === 402 ||
      code === 'VARIATION_LIMIT_EXCEEDED' ||
      code === 'NO_USAGE_BALANCE' ||
      haystack.includes('variation_limit_exceeded') ||
      haystack.includes('no_usage_balance')
    ) {
      return new TryOnServiceError(
        serverUserMessage ||
          'Variations are a Pro feature. Upgrade to change scene, pose, or color.',
        'VARIATION_LIMIT_EXCEEDED',
        402,
      );
    }

    // Gemini busy / high demand.
    if (code === 'GEMINI_HIGH_DEMAND' || haystack.includes('high demand') || status === 503) {
      return new TryOnServiceError(
        'The try-on model is busy right now. Please retry in a few seconds.',
        'GEMINI_HIGH_DEMAND',
        503,
      );
    }

    return new TryOnServiceError(
      serverUserMessage || serverMessage || `${variationLabel} failed. Please try again.`,
      code,
      status,
    );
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
   * Runs one pose/scene/color change. The server saves the finished image to
   * the try-on itself (keyed by a request id), so when iOS suspends the app and
   * drops the connection mid-request, the app checks back for the saved result
   * instead of reporting a failure for an image that was made and paid for.
   */
  private async requestVariation({
    userId,
    tryonResultId,
    baseImageUrl,
    label,
    variationType,
    variationValue,
    variationMetadata,
    targets,
  }: {
    userId: string;
    tryonResultId: string;
    baseImageUrl: string;
    label: string;
    variationType: 'pose' | 'scene' | 'color';
    variationValue: string;
    variationMetadata: Record<string, any>;
    targets: Record<string, unknown>;
  }): Promise<{ variationImageUrl: string; variationRecord: TryOnVariation }> {
    const requestId = createVariationRequestId();
    let response: { data: any; error: any };
    try {
      response = await supabase.functions.invoke('gemini-virtual-tryon', {
        body: {
          operation: 'generate_variation',
          userId,
          baseImageUrl,
          ...targets,
          tryonResultId,
          requestId,
          persistResult: true,
          variationType,
          variationValue,
          variationMetadata,
        },
      });
    } catch (error) {
      response = { data: null, error };
    }

    if (response.error) {
      if (isConnectionDropError(response.error)) {
        console.warn(`📶 ${label} connection dropped; checking whether the server finished it`);
        const saved = await this.waitForServerSavedVariation(tryonResultId, requestId);
        if (saved?.image_url) {
          return { variationImageUrl: saved.image_url, variationRecord: saved };
        }
        throw new TryOnServiceError(
          `Your ${label.toLowerCase()} is still being made. It will appear on this look shortly.`,
          'VARIATION_PENDING',
          202,
        );
      }
      throw await this.resolveVariationError(response.error, label);
    }

    const data = response.data;
    const variationImageUrl = data?.data?.variationImageUrl;
    if (!data?.success || !variationImageUrl) {
      throw new Error(data?.error || `${label} failed`);
    }

    // The server already saved it: don't save a second copy.
    if (data.data.persisted && data.data.variation) {
      return { variationImageUrl, variationRecord: data.data.variation as TryOnVariation };
    }

    // Older server versions return the image only; save it here as before.
    const variationRecord = await this.saveVariationSnapshot(
      userId,
      tryonResultId,
      variationType,
      variationValue,
      variationImageUrl,
      variationMetadata,
    );
    await this.updateTryOnImage(tryonResultId, variationImageUrl);
    return { variationImageUrl, variationRecord };
  }

  /** Polls for a variation the server saved under this request id. */
  private async waitForServerSavedVariation(
    tryonResultId: string,
    requestId: string,
    { timeoutMs = VARIATION_RECOVERY_TIMEOUT_MS, intervalMs = VARIATION_RECOVERY_INTERVAL_MS } = {},
  ): Promise<TryOnVariation | null> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const { data, error } = await supabase
        .from('virtual_tryon_variations')
        .select('*')
        .eq('tryon_result_id', tryonResultId)
        .eq('metadata->>request_id', requestId)
        .limit(1)
        .maybeSingle();
      if (!error && data) return data as TryOnVariation;
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
    return null;
  }

  /**
   * NEW GEMINI METHOD: Generate pose variation for existing try-on result
   * Dynamic pose changes while preserving outfit and styling
   */
  async generatePoseVariation(tryonResultId: string, newPose: string, sourceImageUrl?: string | null): Promise<VirtualTryOnResponse> {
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
      const poseLabel = getPoseLabel(newPose);

      const { variationImageUrl, variationRecord } = await this.requestVariation({
        userId: user.id,
        tryonResultId,
        // Build on the image the user is looking at, not just the latest saved one.
        baseImageUrl: sourceImageUrl || existingResult.result_image_url,
        label: 'Pose change',
        variationType: 'pose',
        variationValue: poseLabel,
        variationMetadata: { pose: poseLabel },
        targets: { targetPose: POSE_PROMPT_DESCRIPTIONS[poseLabel] || newPose },
      });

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
  async generateSceneVariation(tryonResultId: string, newScene: string, sourceImageUrl?: string | null): Promise<VirtualTryOnResponse> {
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

      const { variationImageUrl, variationRecord } = await this.requestVariation({
        userId: user.id,
        tryonResultId,
        // Build on the image the user is looking at, not just the latest saved one.
        baseImageUrl: sourceImageUrl || existingResult.result_image_url,
        label: 'Scene change',
        variationType: 'scene',
        variationValue: newScene,
        variationMetadata: { scene: newScene },
        targets: { targetScene: newScene },
      });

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
      sourceImageUrl?: string | null; // The image on the canvas the change builds on
    } = {},
  ): Promise<TryOnResult | null> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { itemCategory, colorName, targetCategory, targetItemId, targetItemName, sourceImageUrl } = options;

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

      await this.requestVariation({
        userId: user.id,
        tryonResultId,
        // Build on the image the user is looking at, not just the latest saved one.
        baseImageUrl: sourceImageUrl || existingResult.result_image_url,
        label: 'Color change',
        variationType: 'color',
        variationValue: color,
        variationMetadata: {
          colorHex: color,
          colorName: colorName ?? null,
          itemCategory: itemCategory ?? null,
          targetCategory: targetCategory ?? null,
          targetItemId: targetItemId ?? null,
          targetItemName: targetItemName ?? null,
        },
        targets: { targetColor: color, targetCategory, targetItemId, targetItemName },
      });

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
      // Re-throw actionable errors (credit/upgrade, unavailable source image,
      // model busy) so the caller can show the real message; other failures
      // still degrade to null to preserve existing behavior.
      if (error instanceof TryOnServiceError) {
        throw error;
      }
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

      return (data ?? []) as unknown as UserAvatar[];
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

      return data as unknown as UserAvatar | null;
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
  private normalizeMaybeSingleTryOnResult(data: TryOnResult | TryOnResult[] | null | undefined): TryOnResult | null {
    if (Array.isArray(data)) {
      return data[0] ?? null;
    }

    return data ?? null;
  }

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

    return results.map(result => {
      const variations = variationsByResult.get(result.id) ?? [];
      const hasBaseVariation = variations.some(variation => variation.variation_type === 'base');

      if (!hasBaseVariation && result.result_image_url) {
        variations.unshift({
          id: `base-${result.id}`,
          user_id: result.user_id,
          tryon_result_id: result.id,
          variation_type: 'base',
          variation_value: 'Original',
          image_url: result.result_image_url,
          metadata: {
            ...(result.processing_metadata ?? {}),
            synthetic: true,
            sourceResultId: result.id,
          },
          created_at: result.created_at,
        });
      }

      return {
        ...result,
        variations,
      };
    });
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
        clothing_item_data: {
          items: orderedSessionResults.flatMap((result) => this.extractResultClothingItems(result)),
          totalItems: orderedSessionResults.reduce(
            (total, result) => total + this.extractResultClothingItems(result).length,
            0,
          ),
        },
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

      const result = this.normalizeMaybeSingleTryOnResult(data as TryOnResult | TryOnResult[] | null);

      if (!result) {
        return null;
      }

      try {
        await this.ensureBaseVariation(user.id, result);
        const [enriched] = await this.enrichResultsWithVariations([result]);
        return enriched;
      } catch (variationError) {
        console.error('Failed to enrich try-on result with variations:', variationError);
        return result;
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
    const user = await getCurrentUser();
    if (!user) {
      throw new Error('User not authenticated');
    }

    let attempts = 0;
    const pollStartedAt = Date.now();
    
    while (attempts < maxAttempts) {
      const pollAttempt = attempts + 1;
      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('id', tryonResultId)
        .eq('user_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw new Error(error.message);
      }

      const result = this.normalizeMaybeSingleTryOnResult(data as TryOnResult | TryOnResult[] | null);
      
      if (result) {
        const asyncJob = result.processing_metadata?.async_job || {};
        console.log('🔁 Try-on poll status:', {
          tryonResultId,
          attempt: pollAttempt,
          elapsedMs: Date.now() - pollStartedAt,
          responseShape: Array.isArray(data) ? 'array' : 'object',
          rowCount: Array.isArray(data) ? (data as TryOnResult[]).length : undefined,
          status: result.processing_status,
          asyncStatus: asyncJob.status,
          hasImage: !!result.result_image_url,
          updatedAt: result.updated_at,
        });

        if (result.processing_status === 'completed') {
          void this.ensureBaseVariation(user.id, result).catch((variationError) => {
            console.error('Failed to create completed try-on base variation:', variationError);
          });
          return result;
        }

        if (result.processing_status === 'failed') {
          return result;
        }
      } else {
        console.log('🔁 Try-on poll status:', {
          tryonResultId,
          attempt: pollAttempt,
          elapsedMs: Date.now() - pollStartedAt,
          status: 'missing',
          hasImage: false,
        });
      }
      
      await new Promise(resolve => setTimeout(resolve, TRY_ON_RESULT_POLL_INTERVAL_MS));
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
  ): Promise<VideoGenerationStartResult> {
    try {
      if (!await waitForVideoForeground(options.signal)) {
        return { success: false, message: 'Video observation cancelled', error: 'VIDEO_OBSERVER_CANCELLED' };
      }
      const user = await getCurrentUser();
      if (!user) {
        throw new Error('User not authenticated');
      }

      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      const explicitVariationRecord = options.variationId
        ? tryOnResult.variations?.find(variation => variation.id === options.variationId) ?? null
        : null;

      const resolvedImageUrl = options.imageUrl
        ?? explicitVariationRecord?.image_url
        ?? tryOnResult.result_image_url
        ?? null;

      if (!resolvedImageUrl) {
        throw new Error('No image available for video generation');
      }

      // The canvas can supply only its active image URL. Resolve that URL back
      // to an owned, non-base variation so the Edge Function can validate the
      // exact source row. Never turn a synthetic/base gallery item into a
      // selected variation identity.
      const inferredVariationRecord = options.variationId
        ? null
        : tryOnResult.variations?.find(variation =>
            variation.variation_type !== 'base'
            && variation.image_url === resolvedImageUrl
          ) ?? null;
      const variationRecord = explicitVariationRecord ?? inferredVariationRecord;
      const canonicalVariationId = options.variationId ?? variationRecord?.id ?? null;
      const canonicalBaseImageUrl = variationRecord?.variation_type !== 'base'
        ? tryOnResult.variations?.find(variation =>
            variation.variation_type === 'base' && Boolean(variation.image_url)
          )?.image_url ?? null
        : null;
      const originalImageUrl = canonicalBaseImageUrl ?? tryOnResult.result_image_url ?? null;

      const generationOptions: VideoGenerationOptions = {
        ...options,
        variationId: canonicalVariationId,
        variationType: options.variationType ?? variationRecord?.variation_type,
        variationValue: options.variationValue ?? variationRecord?.variation_value ?? null,
        variationLabel: options.variationLabel ?? this.getVariationLabelFromRecord(variationRecord),
        imageUrl: resolvedImageUrl,
      };

      const videoProvider = (process.env.EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER || 'veo').toLowerCase();
      if (videoProvider !== 'veo') {
        return {
          success: false,
          message: 'Unsupported video generation provider. Set EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER=veo.',
          error: 'VIDEO_PROVIDER_UNSUPPORTED'
        };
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

  private getVariationLabelFromRecord(variation?: TryOnVariation | null): string | null {
    if (!variation) {
      return null;
    }

    const metadata = variation.metadata ?? {};

    switch (variation.variation_type) {
      case 'pose':
        return variation.variation_value ? getPoseLabel(variation.variation_value) : 'Pose variation';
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
   * Generate video using Supabase Edge Function + Google Veo
   */
  private async generateVeoVideoForResult(
    tryOnResultId: string,
    user: any,
    options: VideoGenerationOptions
  ): Promise<VideoGenerationStartResult> {
    try {
      if (!await waitForVideoForeground(options.signal)) {
        return { success: false, message: 'Video observation cancelled', error: 'VIDEO_OBSERVER_CANCELLED' };
      }
      const tryOnResult = await this.getTryOnResult(tryOnResultId);
      if (!tryOnResult) {
        throw new Error('Try-on result not found');
      }

      const targetImageUrl = options.imageUrl ?? tryOnResult.result_image_url;
      if (!targetImageUrl) {
        throw new Error('No image available for video generation');
      }

      // Each variation (original, scene, colour, pose) has its own video, so
      // only this look's video blocks a new one, and only until the user
      // asks for a new video.
      const requestedVariationId = options.variationId ?? null;
      if (isPendingVideoForOtherVariation(tryOnResult, requestedVariationId)) {
        return {
          success: false,
          message: 'Another video for this look is still being made',
          error: 'VIDEO_IN_PROGRESS',
        };
      }

      if (!options.forceNew && getSourceVideoUrl(tryOnResult, requestedVariationId)) {
        return {
          success: false,
          message: 'Video already exists for this look',
          error: 'VIDEO_ALREADY_EXISTS'
        };
      }

      if (hasPendingVeoOperation(tryOnResult)) {
        return {
          success: true,
          message: 'Video generation already in progress — polling for completion',
        };
      }

      const { data, error } = await supabase.functions.invoke('veo-video-generation', {
        body: buildVideoStartRequest(tryOnResultId, targetImageUrl, {
          variationId: options.variationId,
          variationType: options.variationType,
          variationValue: options.variationValue,
          variationLabel: options.variationLabel,
        }),
      }).catch(error => ({ data: null, error }));

      if (error) {
        if (isConnectionDropError(error)) {
          // The start may have reached the provider. Observe the saved job;
          // never submit another paid generation to recover a lost response.
          return {
            success: true,
            message: 'Video request interrupted; checking its saved status',
            startRecovery: {
              previousRequestedAt: tryOnResult.processing_metadata?.video_requested_at ?? null,
            },
          };
        }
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

      const startMetadata = parseVideoGenerationStartMetadata(data?.data);

      return {
        success: true,
        message: 'Video generation started — polling for completion',
        ...startMetadata,
      };
    } catch (error) {
      console.error('❌ Veo video generation failed:', error);
      // Surface the underlying error text (e.g. the Pro/paywall message from the
      // Edge Function) as `message` so callers can present it. Falling back to a
      // generic string only when there is no usable message.
      const detail = error instanceof Error ? error.message : 'Unknown error';
      return {
        success: false,
        message: detail || 'Failed to start Veo video generation',
        error: detail
      };
    }
  }

  /**
   * Poll for video generation completion.
   * For Veo jobs this also triggers the edge function's 'check' action on each
   * tick so the server-side pipeline (download / upload / persist) is driven
   * by the client's poll cadence rather than a long-running request.
   */
  async pollVideoGeneration(
    tryOnResultId: string,
    options: VideoGenerationPollingOptions = {},
  ): Promise<TryOnResult | null> {
    const {
      maxAttempts = VIDEO_POLL_MAX_ATTEMPTS,
      recovery,
      signal,
      startRecovery,
    } = options;
    let attempts = 0;
    let lastResult: TryOnResult | null = null;
    let startConfirmed = !startRecovery;
    
    console.log(`🔄 Starting video generation polling for ${tryOnResultId} (max ${maxAttempts} attempts)`);
    
    while (attempts < maxAttempts) {
      if (!await waitForVideoForeground(signal)) return null;
      let result: TryOnResult | null;
      try {
        result = await this.getTryOnResult(tryOnResultId);
      } catch (error) {
        if (!isConnectionDropError(error)) throw error;
        result = null;
      }
      if (signal?.aborted) return null;

      if (!startConfirmed && result) {
        const requestedAt = result.processing_metadata?.video_requested_at;
        startConfirmed = Boolean(result.result_video_url) || (
          typeof requestedAt === 'string' && requestedAt.length > 0
          && requestedAt !== startRecovery?.previousRequestedAt
        );
        if (!startConfirmed) result = null;
      }
      
      if (result) {
        lastResult = result;
        const metadata = (result.processing_metadata ?? {}) as Record<string, any>;
        const originalImageUrl = metadata?.video_original_image_url ?? null;
        const videoVariationId = metadata?.video_variation_id ?? null;
        const isVeoJob = metadata?.video_provider === 'google_veo';

        if (videoVariationId && originalImageUrl && result.result_image_url && result.result_image_url !== originalImageUrl) {
          await this.restoreResultImage(tryOnResultId, originalImageUrl);
          if (signal?.aborted) return null;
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

        if (result.result_video_url || metadata.video_generation_status === 'failed'
          || (result.processing_status === 'failed' && metadata.video_generation_status !== 'processing')) {
          console.log('✅ Video generation completed or failed:', {
            status: result.processing_status,
            hasVideo: !!result.result_video_url,
            errorMessage: result.error_message
          });
          return result;
        }

        // For Veo jobs, call the 'check' action to advance the pipeline server-side
        if (isVeoJob && (metadata?.veo_operation_name || recovery)) {
          try {
            if (signal?.aborted) return null;
            const { data } = await supabase.functions.invoke('veo-video-generation', {
              body: buildVideoCheckRequest(tryOnResultId, metadata, recovery),
            });
            if (signal?.aborted) return null;
            if (data?.data?.status === 'completed' || data?.data?.status === 'failed') {
              const freshResult = await this.getTryOnResult(tryOnResultId);
              if (signal?.aborted) return null;
              if (freshResult) return freshResult;
            }
          } catch (checkErr) {
            if (signal?.aborted) return null;
            console.warn('Veo check call failed (will retry):', checkErr);
          }
        }
      } else {
        console.log(`📊 Polling attempt ${attempts + 1}/${maxAttempts}: no result yet`);
      }

      attempts++;
      if (attempts < maxAttempts && !await waitForVideoPollInterval(signal)) return null;
    }
    
    console.log('⏰ Video generation polling timed out after', maxAttempts, 'attempts');
    return lastResult;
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
