/**
 * Local Avatar Service
 * Direct nano-banana integration for avatar creation with single-step processing
 */

import { FalService, ProcessingResult, AIServiceConfig, AIDataService, ProgressSession, progressTracker } from '../base';

export interface AvatarCreationRequest {
  userPhotoBase64: string;
  userId: string;
  avatarType?: 'custom' | 'generic';
  qualityLevel?: 'standard' | 'high' | 'ultra';
  metadata?: Record<string, any>;
}

export interface AvatarCreationResponse {
  success: boolean;
  message: string;
  avatarId?: string;
  avatarUrl?: string;
  originalImageUrl?: string;
  qualityScore?: number;
  processingTime?: number;
  executionId?: string;
  error?: string;
}

export interface ImageUploadResult {
  url: string;
  fileName: string;
  fileSize: number;
}

export class LocalAvatarServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public phase?: 'upload' | 'processing' | 'storage'
  ) {
    super(message);
    this.name = 'LocalAvatarServiceError';
  }
}

export class LocalAvatarService {
  private falService: FalService;
  private dataService: AIDataService;

  constructor() {
    this.falService = new FalService();
    this.dataService = new AIDataService();
  }

  /**
   * Create avatar using nano-banana with single-step processing
   */
  async createAvatar(request: AvatarCreationRequest): Promise<AvatarCreationResponse> {
    const executionId = AIServiceConfig.generateRequestId('avatar');
    let progressSession: ProgressSession | null = null;

    try {
      // Validate feature flag
      if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_AVATAR_CREATION) {
        throw new LocalAvatarServiceError(
          'Local avatar creation is disabled. Please use the n8n workflow.',
          null,
          'processing'
        );
      }

      // Validate input
      this.validateAvatarRequest(request);

      // Create progress tracking session
      progressSession = progressTracker.createProgressSession(
        'avatar_creation',
        executionId,
        'Starting avatar creation...'
      );

      console.log('🎨 Starting Local Avatar Creation:', {
        userId: request.userId,
        executionId,
        qualityLevel: request.qualityLevel || 'high'
      });

      // Step 1: Upload and process image (0% → 10%)
      await progressSession.update(5, 'Processing image upload...');

      const uploadResult = await this.processImageUpload(
        request.userPhotoBase64,
        request.userId
      );

      await progressSession.update(10, 'Image uploaded successfully');

      // Step 2: Create processing record for tracking (10% → 15%)
      const processingRecordId = await this.dataService.createProcessingRecord(
        'avatar_creation',
        request.userId,
        {
          executionId,
          originalImageUrl: uploadResult.url,
          qualityLevel: request.qualityLevel || 'high',
          avatarType: request.avatarType || 'custom'
        }
      );

      await progressSession.update(15, 'Processing record created');

      // Step 3: Process with nano-banana (15% → 90%)
      const avatarResult = await this.processWithNanoBanana({
        imageUrl: uploadResult.url,
        qualityLevel: request.qualityLevel || 'high',
        progressCallback: (progress) => {
          const adjustedProgress = 15 + (progress * 0.75); // 15% to 90%
          progressSession?.update(adjustedProgress, 'AI processing in progress...');
        }
      });

      await progressSession.update(90, 'Avatar generation completed');

      // Step 4: Save result to database (90% → 100%)
      const avatarId = await this.dataService.updateProcessingStatus(
        'avatar_creation',
        processingRecordId,
        'completed',
        {
          avatar_url: avatarResult.imageUrl,
          original_image_url: uploadResult.url,
          processing_metadata: {
            ...avatarResult.metadata,
            executionId,
            processingTime: avatarResult.processingTime,
            uploadResult
          },
          quality_score: avatarResult.qualityMetrics.score
        }
      );

      await progressSession.complete('Avatar creation completed successfully');

      const response: AvatarCreationResponse = {
        success: true,
        message: 'Avatar created successfully using nano-banana',
        avatarId: processingRecordId, // Use the processing record ID as avatar ID
        avatarUrl: avatarResult.imageUrl,
        originalImageUrl: uploadResult.url,
        qualityScore: avatarResult.qualityMetrics.score,
        processingTime: avatarResult.processingTime,
        executionId
      };

      console.log('✅ Local Avatar Creation Completed:', {
        avatarId: response.avatarId,
        qualityScore: response.qualityScore,
        processingTime: response.processingTime
      });

      return response;

    } catch (error) {
      console.error('❌ Local Avatar Creation Failed:', error);

      if (progressSession) {
        await progressSession.fail(
          `Avatar creation failed: ${error.message}`,
          error
        );
      }

      return {
        success: false,
        message: 'Failed to create avatar',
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
   * Process image with nano-banana using your specific prompt
   */
  private async processWithNanoBanana(params: {
    imageUrl: string;
    qualityLevel: 'standard' | 'high' | 'ultra';
    progressCallback?: (progress: number) => void;
  }): Promise<ProcessingResult> {
    try {
      // Get optimized settings based on quality level
      const settings = this.getQualitySettings(params.qualityLevel);

      const result = await this.falService.submitRequest({
        endpoint: AIServiceConfig.ENDPOINTS.NANO_BANANA,
        input: {
          image_url: params.imageUrl,
          prompt: AIServiceConfig.PROMPTS.AVATAR_CREATION, // Your specific prompt
          negative_prompt: AIServiceConfig.PROMPTS.NEGATIVE_PROMPT,
          num_inference_steps: settings.num_inference_steps,
          guidance_scale: settings.guidance_scale,
          strength: settings.strength,
          width: settings.width,
          height: settings.height,
          seed: AIServiceConfig.getRandomSeed()
        },
        progressCallback: params.progressCallback,
        timeout: AIServiceConfig.TIMEOUTS.AVATAR_CREATION
      });

      return result;

    } catch (error) {
      console.error('❌ Nano-banana processing failed:', error);
      throw new LocalAvatarServiceError(
        `Avatar processing failed: ${error.message}`,
        error,
        'processing'
      );
    }
  }

  /**
   * Process and upload user image
   */
  private async processImageUpload(
    userPhotoBase64: string,
    userId: string
  ): Promise<ImageUploadResult> {
    try {
      // Validate base64 image
      if (!userPhotoBase64 || !userPhotoBase64.startsWith('data:image/')) {
        throw new LocalAvatarServiceError(
          'Invalid image format. Please provide a valid base64 image.',
          null,
          'upload'
        );
      }

      // Extract image data and metadata
      const [header, imageData] = userPhotoBase64.split(',');
      const mimeType = header.match(/data:image\/([^;]+)/)?.[1] || 'jpeg';
      const fileName = `avatar_source_${userId}_${Date.now()}.${mimeType}`;

      // Convert to blob for upload
      const imageBlob = this.base64ToBlob(userPhotoBase64);
      const fileSize = imageBlob.size;

      // Validate file size (max 10MB)
      if (fileSize > AIServiceConfig.QUALITY.MAX_FILE_SIZE_MB * 1024 * 1024) {
        throw new LocalAvatarServiceError(
          `Image too large. Maximum size is ${AIServiceConfig.QUALITY.MAX_FILE_SIZE_MB}MB.`,
          null,
          'upload'
        );
      }

      // Upload to Supabase storage
      const { data, error } = await supabase.storage
        .from('avatars')
        .upload(`originals/${fileName}`, imageBlob, {
          contentType: `image/${mimeType}`,
          upsert: false
        });

      if (error) {
        throw new LocalAvatarServiceError(
          `Image upload failed: ${error.message}`,
          error,
          'upload'
        );
      }

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(data.path);

      return {
        url: urlData.publicUrl,
        fileName,
        fileSize
      };

    } catch (error) {
      console.error('❌ Image upload failed:', error);
      throw error instanceof LocalAvatarServiceError ? error :
        new LocalAvatarServiceError(`Image upload failed: ${error.message}`, error, 'upload');
    }
  }

  /**
   * Get quality settings based on level
   */
  private getQualitySettings(qualityLevel: 'standard' | 'high' | 'ultra') {
    const baseSettings = AIServiceConfig.MODEL_SETTINGS.AVATAR_CREATION;

    switch (qualityLevel) {
      case 'ultra':
        return {
          ...baseSettings,
          num_inference_steps: 75,
          guidance_scale: 8.0,
          strength: 0.9
        };
      case 'high':
        return baseSettings;
      case 'standard':
        return {
          ...baseSettings,
          num_inference_steps: 35,
          guidance_scale: 7.0,
          strength: 0.75
        };
      default:
        return baseSettings;
    }
  }

  /**
   * Validate avatar creation request
   */
  private validateAvatarRequest(request: AvatarCreationRequest): void {
    if (!request.userPhotoBase64) {
      throw new LocalAvatarServiceError('User photo is required');
    }

    if (!request.userId) {
      throw new LocalAvatarServiceError('User ID is required');
    }

    if (!request.userPhotoBase64.startsWith('data:image/')) {
      throw new LocalAvatarServiceError('Invalid image format. Must be base64 encoded image.');
    }
  }

  /**
   * Convert base64 to blob
   */
  private base64ToBlob(base64: string): Blob {
    const [header, data] = base64.split(',');
    const mimeType = header.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
    const byteCharacters = atob(data);
    const byteNumbers = new Array(byteCharacters.length);

    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }

    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: mimeType });
  }

  /**
   * Get user's avatars
   */
  async getUserAvatars(userId: string): Promise<any[]> {
    try {
      return await this.dataService.getUserAvatars(userId);
    } catch (error) {
      console.error('❌ Failed to get user avatars:', error);
      throw new LocalAvatarServiceError(
        `Failed to retrieve avatars: ${error.message}`,
        error
      );
    }
  }

  /**
   * Get latest avatar for user
   */
  async getLatestAvatar(userId: string): Promise<any | null> {
    try {
      return await this.dataService.getLatestAvatar(userId);
    } catch (error) {
      console.error('❌ Failed to get latest avatar:', error);
      throw new LocalAvatarServiceError(
        `Failed to retrieve latest avatar: ${error.message}`,
        error
      );
    }
  }

  /**
   * Health check for avatar service
   */
  async healthCheck(): Promise<boolean> {
    try {
      const falHealthy = await this.falService.healthCheck();
      const dataHealthy = await this.dataService.healthCheck();

      return falHealthy && dataHealthy;
    } catch (error) {
      console.warn('⚠️ Avatar service health check failed:', error.message);
      return false;
    }
  }
}

// Import supabase (needed for image upload)
import { supabase } from '../../../lib/supabase';