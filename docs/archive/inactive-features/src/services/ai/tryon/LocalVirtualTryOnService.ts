/**
 * Local Virtual Try-On Service
 * Direct nano-banana integration for virtual try-on with avatar retrieval
 */

import { FalService, ProcessingResult, AIServiceConfig, AIDataService, ProgressSession, progressTracker, UserAvatar } from '../base';

export interface ClothingItem {
  id: string;
  imageUrl: string;
  name: string;
  category: string;
  categoryType?: 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories';
  priority?: number;
  brand?: string;
  price?: string;
}

export interface VirtualTryOnRequest {
  userId: string;
  avatarId?: string; // If not provided, will use latest avatar
  clothingItems: ClothingItem[];
  tryOnMode?: 'single' | 'outfit';
  qualityLevel?: 'standard' | 'high' | 'ultra';
  outputFormat?: 'image' | 'video' | 'both';
  metadata?: Record<string, any>;
}

export interface VirtualTryOnResponse {
  success: boolean;
  message: string;
  tryOnId?: string;
  resultImageUrl?: string;
  resultVideoUrl?: string;
  avatarUsed?: UserAvatar;
  clothingItems?: ClothingItem[];
  qualityScore?: number;
  processingTime?: number;
  executionId?: string;
  canGenerateVideo?: boolean;
  error?: string;
}

export interface TryOnProcessingParams {
  avatarUrl: string;
  clothingItems: ClothingItem[];
  qualityLevel: 'standard' | 'high' | 'ultra';
  progressCallback?: (progress: number) => void;
}

export class LocalVirtualTryOnServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public phase?: 'validation' | 'avatar_retrieval' | 'processing' | 'storage'
  ) {
    super(message);
    this.name = 'LocalVirtualTryOnServiceError';
  }
}

export class LocalVirtualTryOnService {
  private falService: FalService;
  private dataService: AIDataService;

  constructor() {
    this.falService = new FalService();
    this.dataService = new AIDataService();
  }

  /**
   * Perform virtual try-on with direct avatar retrieval
   */
  async performTryOn(request: VirtualTryOnRequest): Promise<VirtualTryOnResponse> {
    const executionId = AIServiceConfig.generateRequestId('tryon');
    let progressSession: ProgressSession | null = null;

    try {
      // Validate feature flag
      if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIRTUAL_TRYON) {
        throw new LocalVirtualTryOnServiceError(
          'Local virtual try-on is disabled. Please use the n8n workflow.',
          null,
          'validation'
        );
      }

      // Validate request
      this.validateTryOnRequest(request);

      // Create progress tracking session
      progressSession = progressTracker.createProgressSession(
        'virtual_tryon',
        executionId,
        'Starting virtual try-on...'
      );

      console.log('👗 Starting Local Virtual Try-On:', {
        userId: request.userId,
        avatarId: request.avatarId,
        clothingItemsCount: request.clothingItems.length,
        executionId,
        tryOnMode: request.tryOnMode || 'single'
      });

      // Step 1: Retrieve and validate avatar (0% → 20%)
      await progressSession.update(5, 'Retrieving user avatar...');

      const avatar = await this.retrieveUserAvatar(request.userId, request.avatarId);

      await progressSession.update(15, 'Avatar retrieved successfully');

      // Step 2: Validate clothing items and prepare for processing (20% → 25%)
      const validatedClothingItems = this.validateAndPrepareClothingItems(request.clothingItems);

      if (request.tryOnMode === 'outfit' && validatedClothingItems.length > 1) {
        const validation = this.validateOutfitCombination(validatedClothingItems);
        if (!validation.valid) {
          throw new LocalVirtualTryOnServiceError(
            validation.message || 'Invalid clothing combination',
            null,
            'validation'
          );
        }
      }

      await progressSession.update(20, 'Clothing items validated');

      // Step 3: Create processing record (25% → 30%)
      const processingRecordId = await this.dataService.createProcessingRecord(
        'virtual_tryon',
        request.userId,
        {
          executionId,
          avatarId: avatar.id,
          clothingItems: validatedClothingItems,
          tryOnMode: request.tryOnMode || 'single',
          qualityLevel: request.qualityLevel || 'high'
        }
      );

      await progressSession.update(25, 'Processing record created');

      // Step 4: Process with nano-banana (30% → 85%)
      const tryOnResult = await this.processWithNanoBanana({
        avatarUrl: avatar.avatar_url,
        clothingItems: validatedClothingItems,
        qualityLevel: request.qualityLevel || 'high',
        progressCallback: (progress) => {
          const adjustedProgress = 25 + (progress * 0.6); // 25% to 85%
          progressSession?.update(adjustedProgress, 'AI try-on processing...');
        }
      });

      await progressSession.update(85, 'Try-on processing completed');

      // Step 5: Save result to database (85% → 100%)
      await this.dataService.updateProcessingStatus(
        'virtual_tryon',
        processingRecordId,
        'completed',
        {
          avatar_id: avatar.id,
          clothing_item_data: {
            items: validatedClothingItems,
            tryOnMode: request.tryOnMode || 'single'
          },
          result_image_url: tryOnResult.imageUrl,
          processing_metadata: {
            ...tryOnResult.metadata,
            executionId,
            processingTime: tryOnResult.processingTime,
            avatarUsed: avatar
          },
          quality_score: tryOnResult.qualityMetrics.score
        }
      );

      await progressSession.complete('Virtual try-on completed successfully');

      const response: VirtualTryOnResponse = {
        success: true,
        message: 'Virtual try-on completed successfully using nano-banana',
        tryOnId: processingRecordId,
        resultImageUrl: tryOnResult.imageUrl,
        avatarUsed: avatar,
        clothingItems: validatedClothingItems,
        qualityScore: tryOnResult.qualityMetrics.score,
        processingTime: tryOnResult.processingTime,
        executionId,
        canGenerateVideo: true // Local video service available
      };

      console.log('✅ Local Virtual Try-On Completed:', {
        tryOnId: response.tryOnId,
        qualityScore: response.qualityScore,
        processingTime: response.processingTime
      });

      return response;

    } catch (error) {
      console.error('❌ Local Virtual Try-On Failed:', error);

      if (progressSession) {
        await progressSession.fail(
          `Virtual try-on failed: ${error.message}`,
          error
        );
      }

      return {
        success: false,
        message: 'Failed to perform virtual try-on',
        error: error.message,
        executionId
      };
    } finally {
      // Clean up progress session
      if (progressSession) {
        setTimeout(() => progressSession?.cleanup(), 30000); // Clean up after 30 seconds
      }
    }
  }

  /**
   * Retrieve user avatar for try-on
   */
  private async retrieveUserAvatar(userId: string, avatarId?: string): Promise<UserAvatar> {
    try {
      let avatar: UserAvatar | null;

      if (avatarId) {
        // Get specific avatar
        avatar = await this.dataService.getAvatarById(avatarId, userId);
        if (!avatar) {
          throw new LocalVirtualTryOnServiceError(
            `Avatar not found: ${avatarId}`,
            null,
            'avatar_retrieval'
          );
        }
      } else {
        // Get latest avatar
        avatar = await this.dataService.getLatestAvatar(userId);
        if (!avatar) {
          throw new LocalVirtualTryOnServiceError(
            'No avatars found for user. Please create an avatar first.',
            null,
            'avatar_retrieval'
          );
        }
      }

      // Validate avatar URL
      if (!avatar.avatar_url) {
        throw new LocalVirtualTryOnServiceError(
          'Avatar has no image URL',
          null,
          'avatar_retrieval'
        );
      }

      console.log('✅ Avatar retrieved for try-on:', {
        avatarId: avatar.id,
        avatarUrl: avatar.avatar_url.substring(0, 50) + '...'
      });

      return avatar;

    } catch (error) {
      console.error('❌ Avatar retrieval failed:', error);
      throw error instanceof LocalVirtualTryOnServiceError ? error :
        new LocalVirtualTryOnServiceError(
          `Failed to retrieve avatar: ${error.message}`,
          error,
          'avatar_retrieval'
        );
    }
  }

  /**
   * Process virtual try-on with nano-banana
   */
  private async processWithNanoBanana(params: TryOnProcessingParams): Promise<ProcessingResult> {
    try {
      // Build optimized prompt for try-on
      const prompt = this.buildTryOnPrompt(params.clothingItems);

      // Get quality settings
      const settings = this.getQualitySettings(params.qualityLevel);

      // Prepare image URLs (avatar + clothing items)
      const imageUrls = [
        params.avatarUrl,
        ...params.clothingItems.slice(0, 3).map(item => item.imageUrl)
      ].filter(Boolean);

      console.log('🎨 Processing with nano-banana:', {
        imageCount: imageUrls.length,
        prompt: prompt.substring(0, 100) + '...',
        settings
      });

      const result = await this.falService.submitRequest({
        endpoint: AIServiceConfig.ENDPOINTS.NANO_BANANA,
        input: {
          image_url: params.avatarUrl,
          image_urls: imageUrls,
          prompt: prompt,
          negative_prompt: AIServiceConfig.PROMPTS.NEGATIVE_PROMPT,
          num_inference_steps: settings.num_inference_steps,
          guidance_scale: settings.guidance_scale,
          strength: settings.strength,
          width: settings.width,
          height: settings.height,
          seed: AIServiceConfig.getRandomSeed()
        },
        progressCallback: params.progressCallback,
        timeout: AIServiceConfig.TIMEOUTS.VIRTUAL_TRYON
      });

      return result;

    } catch (error) {
      console.error('❌ Nano-banana try-on processing failed:', error);
      throw new LocalVirtualTryOnServiceError(
        `Try-on processing failed: ${error.message}`,
        error,
        'processing'
      );
    }
  }

  /**
   * Build optimized prompt for try-on based on clothing items
   */
  private buildTryOnPrompt(clothingItems: ClothingItem[]): string {
    const basePrompt = AIServiceConfig.PROMPTS.VIRTUAL_TRYON;

    // Add specific clothing descriptions
    const clothingDescriptions = clothingItems.map(item => {
      const category = item.categoryType || this.inferCategoryType(item.category);
      return `${category}: ${item.name}`;
    }).join(', ');

    // Build enhanced prompt
    const enhancedPrompt = `${basePrompt} The clothing items are: ${clothingDescriptions}. Ensure perfect fit and natural draping of all garments.`;

    return enhancedPrompt;
  }

  /**
   * Validate and prepare clothing items
   */
  private validateAndPrepareClothingItems(clothingItems: ClothingItem[]): ClothingItem[] {
    if (!clothingItems || clothingItems.length === 0) {
      throw new LocalVirtualTryOnServiceError(
        'At least one clothing item is required',
        null,
        'validation'
      );
    }

    if (clothingItems.length > 3) {
      console.warn('⚠️ Too many clothing items, limiting to first 3');
      clothingItems = clothingItems.slice(0, 3);
    }

    // Validate each item
    const validatedItems = clothingItems.map((item, index) => {
      if (!item.imageUrl) {
        throw new LocalVirtualTryOnServiceError(
          `Clothing item ${index + 1} has no image URL`,
          null,
          'validation'
        );
      }

      if (!item.imageUrl.startsWith('http')) {
        throw new LocalVirtualTryOnServiceError(
          `Invalid image URL for clothing item ${index + 1}`,
          null,
          'validation'
        );
      }

      return {
        ...item,
        categoryType: item.categoryType || this.inferCategoryType(item.category),
        priority: item.priority || index
      };
    });

    // Sort by priority
    return validatedItems.sort((a, b) => (a.priority || 0) - (b.priority || 0));
  }

  /**
   * Validate outfit combination
   */
  private validateOutfitCombination(clothingItems: ClothingItem[]): { valid: boolean; message?: string } {
    const categories = clothingItems.map(item => item.categoryType);

    // Check for conflicting items
    const topCount = categories.filter(cat => cat === 'tops').length;
    const bottomCount = categories.filter(cat => cat === 'bottoms').length;
    const dressCount = categories.filter(cat => cat === 'dresses').length;

    if (dressCount > 0 && (topCount > 0 || bottomCount > 0)) {
      return {
        valid: false,
        message: 'Cannot combine dresses with tops or bottoms'
      };
    }

    if (topCount > 1) {
      return {
        valid: false,
        message: 'Cannot wear multiple tops at once'
      };
    }

    if (bottomCount > 1) {
      return {
        valid: false,
        message: 'Cannot wear multiple bottoms at once'
      };
    }

    return { valid: true };
  }

  /**
   * Infer category type from category string
   */
  private inferCategoryType(category: string): ClothingItem['categoryType'] {
    const lowerCategory = category.toLowerCase();

    if (lowerCategory.includes('dress') || lowerCategory.includes('gown')) {
      return 'dresses';
    }
    if (lowerCategory.includes('shirt') || lowerCategory.includes('top') ||
        lowerCategory.includes('blouse') || lowerCategory.includes('sweater')) {
      return 'tops';
    }
    if (lowerCategory.includes('pant') || lowerCategory.includes('jean') ||
        lowerCategory.includes('short') || lowerCategory.includes('skirt')) {
      return 'bottoms';
    }
    if (lowerCategory.includes('jacket') || lowerCategory.includes('coat') ||
        lowerCategory.includes('blazer')) {
      return 'outerwear';
    }
    if (lowerCategory.includes('shoe') || lowerCategory.includes('boot') ||
        lowerCategory.includes('sneaker')) {
      return 'footwear';
    }

    return 'accessories';
  }

  /**
   * Get quality settings based on level
   */
  private getQualitySettings(qualityLevel: 'standard' | 'high' | 'ultra') {
    const baseSettings = AIServiceConfig.MODEL_SETTINGS.VIRTUAL_TRYON;

    switch (qualityLevel) {
      case 'ultra':
        return {
          ...baseSettings,
          num_inference_steps: 80,
          guidance_scale: 8.5,
          strength: 0.9
        };
      case 'high':
        return baseSettings;
      case 'standard':
        return {
          ...baseSettings,
          num_inference_steps: 45,
          guidance_scale: 7.5,
          strength: 0.8
        };
      default:
        return baseSettings;
    }
  }

  /**
   * Validate try-on request
   */
  private validateTryOnRequest(request: VirtualTryOnRequest): void {
    if (!request.userId) {
      throw new LocalVirtualTryOnServiceError('User ID is required');
    }

    if (!request.clothingItems || request.clothingItems.length === 0) {
      throw new LocalVirtualTryOnServiceError('At least one clothing item is required');
    }

    if (request.clothingItems.length > 3) {
      console.warn('⚠️ More than 3 clothing items provided, will use first 3');
    }
  }

  /**
   * Get try-on results for user
   */
  async getTryOnResults(userId: string, limit: number = 20): Promise<any[]> {
    try {
      return await this.dataService.getTryOnResults(userId, limit);
    } catch (error) {
      console.error('❌ Failed to get try-on results:', error);
      throw new LocalVirtualTryOnServiceError(
        `Failed to retrieve try-on results: ${error.message}`,
        error
      );
    }
  }

  /**
   * Get specific try-on result
   */
  async getTryOnResult(tryOnResultId: string, userId?: string): Promise<any | null> {
    try {
      return await this.dataService.getTryOnResultById(tryOnResultId, userId);
    } catch (error) {
      console.error('❌ Failed to get try-on result:', error);
      throw new LocalVirtualTryOnServiceError(
        `Failed to retrieve try-on result: ${error.message}`,
        error
      );
    }
  }

  /**
   * Health check for virtual try-on service
   */
  async healthCheck(): Promise<boolean> {
    try {
      const falHealthy = await this.falService.healthCheck();
      const dataHealthy = await this.dataService.healthCheck();

      return falHealthy && dataHealthy;
    } catch (error) {
      console.warn('⚠️ Virtual try-on service health check failed:', error.message);
      return false;
    }
  }
}