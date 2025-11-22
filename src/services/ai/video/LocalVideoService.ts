/**
 * Local Video Service
 * Direct kling-video integration for bring-to-life video generation
 */

import { FalService, ProcessingResult, AIServiceConfig, AIDataService, ProgressSession, progressTracker } from '../base';

export interface VideoGenerationRequest {
  userId: string;
  tryOnResultId?: string; // If not provided, will use latest try-on result
  imageUrl?: string; // Alternative to tryOnResultId
  originalImageUrl?: string | null;
  duration?: number; // Video duration in seconds
  qualityLevel?: 'standard' | 'high' | 'ultra';
  motionType?: 'gentle' | 'dynamic' | 'fashion_show';
  prompt?: string;
  metadata?: Record<string, any>;
}

export interface VideoGenerationResponse {
  success: boolean;
  message: string;
  videoId?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  sourceImageUrl?: string;
  duration?: number;
  qualityScore?: number;
  processingTime?: number;
  executionId?: string;
  prompt?: string;
  error?: string;
}

export interface VideoProcessingParams {
  imageUrl: string;
  duration: number;
  qualityLevel: 'standard' | 'high' | 'ultra';
  motionType: 'gentle' | 'dynamic' | 'fashion_show';
  prompt?: string;
  progressCallback?: (progress: number) => void;
}

export class LocalVideoServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public phase?: 'validation' | 'image_retrieval' | 'processing' | 'storage'
  ) {
    super(message);
    this.name = 'LocalVideoServiceError';
  }
}

export class LocalVideoService {
  private falService: FalService;
  private dataService: AIDataService;

  constructor() {
    this.falService = new FalService();
    this.dataService = new AIDataService();
  }

  /**
   * Generate bring-to-life video from try-on result
   */
  async generateVideo(request: VideoGenerationRequest): Promise<VideoGenerationResponse> {
    const executionId = AIServiceConfig.generateRequestId('video');
    let progressSession: ProgressSession | null = null;

    try {
      // Validate feature flag
      if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_VIDEO_GENERATION) {
        throw new LocalVideoServiceError(
          'Local video generation is disabled. Please use the n8n workflow.',
          null,
          'validation'
        );
      }

      // Validate request
      this.validateVideoRequest(request);

      // Create progress tracking session
      progressSession = progressTracker.createProgressSession(
        'video_generation',
        executionId,
        'Starting video generation...'
      );

      console.log('🎬 Starting Local Video Generation:', {
        userId: request.userId,
        tryOnResultId: request.tryOnResultId,
        executionId,
        motionType: request.motionType || 'gentle',
        promptPreview: request.prompt ? `${request.prompt.substring(0, 80)}${request.prompt.length > 80 ? '...' : ''}` : null,
        targetGender: request.metadata?.videoTargetGender ?? null,
        scene: request.metadata?.videoSceneDescription ?? null,
      });

      // Step 1: Retrieve source image (0% → 20%)
      await progressSession.update(5, 'Retrieving source image...');

      const sourceImageUrl = await this.retrieveSourceImage(request.userId, request.tryOnResultId, request.imageUrl);
      const originalImageUrl = request.originalImageUrl ?? request.metadata?.originalImageUrl ?? sourceImageUrl;

      await progressSession.update(15, 'Source image retrieved successfully');

      // Step 2: Create processing record (20% → 25%)
      const processingRecordId = await this.dataService.createProcessingRecord(
        'video_generation',
        request.userId,
        {
          executionId,
          sourceImageUrl,
          originalImageUrl,
          tryOnResultId: request.tryOnResultId,
          duration: request.duration || 5,
          qualityLevel: request.qualityLevel || 'high',
          motionType: request.motionType || 'gentle',
          videoPrompt: request.prompt ?? null,
          videoSceneDescription: request.metadata?.videoSceneDescription ?? null,
          videoTargetGender: request.metadata?.videoTargetGender ?? null,
        }
      );

      await progressSession.update(20, 'Processing record created');

      // Step 3: Process with kling-video (25% → 90%)
      const videoResult = await this.processWithKlingVideo({
        imageUrl: sourceImageUrl,
        duration: request.duration || 5,
        qualityLevel: request.qualityLevel || 'high',
        motionType: request.motionType || 'gentle',
        prompt: request.prompt,
        progressCallback: (progress) => {
          const adjustedProgress = 20 + (progress * 0.7); // 20% to 90%
          progressSession?.update(adjustedProgress, 'AI video generation in progress...');
        }
      });

      await progressSession.update(90, 'Video generation completed');

      // Step 4: Save result to database (90% → 100%)
      await this.dataService.updateProcessingStatus(
        'video_generation',
        processingRecordId,
        'completed',
        {
          result_video_url: videoResult.videoUrl,
          result_image_url: originalImageUrl,
          processing_metadata: {
            ...videoResult.metadata,
            executionId,
            processingTime: videoResult.processingTime,
            duration: request.duration || 5,
            motionType: request.motionType || 'gentle',
            sourceImageUrl,
            originalImageUrl,
            videoPrompt: request.prompt ?? null,
            videoSceneDescription: request.metadata?.videoSceneDescription ?? null,
            videoTargetGender: request.metadata?.videoTargetGender ?? null
          },
          quality_score: videoResult.qualityMetrics.score
        }
      );

      // Update try-on result with video if tryOnResultId provided
      if (request.tryOnResultId && videoResult.videoUrl) {
        await this.dataService.updateTryOnResultWithVideo(request.tryOnResultId, videoResult.videoUrl);
      }

      await progressSession.complete('Video generation completed successfully');

      const response: VideoGenerationResponse = {
        success: true,
        message: 'Video generated successfully using kling-video',
        videoId: processingRecordId,
        videoUrl: videoResult.videoUrl,
        thumbnailUrl: videoResult.thumbnailUrl,
        sourceImageUrl,
        duration: request.duration || 5,
        qualityScore: videoResult.qualityMetrics.score,
        processingTime: videoResult.processingTime,
        executionId,
        prompt: request.prompt,
      };

      console.log('✅ Local Video Generation Completed:', {
        videoId: response.videoId,
        qualityScore: response.qualityScore,
        processingTime: response.processingTime
      });

      return response;

    } catch (error) {
      console.error('❌ Local Video Generation Failed:', error);

      if (progressSession) {
        await progressSession.fail(
          `Video generation failed: ${error.message}`,
          error
        );
      }

      return {
        success: false,
        message: 'Failed to generate video',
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
   * Retrieve source image for video generation
   */
  private async retrieveSourceImage(userId: string, tryOnResultId?: string, imageUrl?: string): Promise<string> {
    try {
      if (imageUrl) {
        // Direct image URL provided
        return imageUrl;
      }

      if (tryOnResultId) {
        // Get specific try-on result
        const tryOnResult = await this.dataService.getTryOnResultById(tryOnResultId, userId);
        if (!tryOnResult) {
          throw new LocalVideoServiceError(
            `Try-on result not found: ${tryOnResultId}`,
            null,
            'image_retrieval'
          );
        }

        if (!tryOnResult.result_image_url) {
          throw new LocalVideoServiceError(
            'Try-on result has no image URL',
            null,
            'image_retrieval'
          );
        }

        return tryOnResult.result_image_url;
      }

      // Get latest try-on result
      const tryOnResults = await this.dataService.getTryOnResults(userId, 1);
      if (!tryOnResults.length) {
        throw new LocalVideoServiceError(
          'No try-on results found for user. Please create a virtual try-on first.',
          null,
          'image_retrieval'
        );
      }

      const latestResult = tryOnResults[0];
      if (!latestResult.result_image_url) {
        throw new LocalVideoServiceError(
          'Latest try-on result has no image URL',
          null,
          'image_retrieval'
        );
      }

      console.log('✅ Source image retrieved for video generation:', {
        tryOnResultId: latestResult.id,
        imageUrl: latestResult.result_image_url.substring(0, 50) + '...'
      });

      return latestResult.result_image_url;

    } catch (error) {
      console.error('❌ Source image retrieval failed:', error);
      throw error instanceof LocalVideoServiceError ? error :
        new LocalVideoServiceError(
          `Failed to retrieve source image: ${error.message}`,
          error,
          'image_retrieval'
        );
    }
  }

  /**
   * Process video generation with kling-video
   */
  private async processWithKlingVideo(params: VideoProcessingParams): Promise<ProcessingResult> {
    try {
      // Build motion prompt based on type or provided prompt override
      const motionPrompt = params.prompt ?? this.buildMotionPrompt(params.motionType);

      // Get quality settings
      const settings = this.getQualitySettings(params.qualityLevel);

      console.log('🎥 Processing with kling-video:', {
        imageUrl: params.imageUrl.substring(0, 50) + '...',
        duration: params.duration,
        motionType: params.motionType,
        settings,
        promptPreview: `${motionPrompt.substring(0, 80)}${motionPrompt.length > 80 ? '...' : ''}`
      });

      const result = await this.falService.submitRequest({
        endpoint: AIServiceConfig.ENDPOINTS.KLING_VIDEO,
        input: {
          image_url: params.imageUrl,
          prompt: motionPrompt,
          duration: params.duration,
          aspect_ratio: settings.aspect_ratio,
          motion_preset: params.motionType,
          seed: AIServiceConfig.getRandomSeed()
        },
        progressCallback: params.progressCallback,
        timeout: AIServiceConfig.TIMEOUTS.VIDEO_GENERATION
      });

      return result;

    } catch (error) {
      console.error('❌ Kling-video processing failed:', error);
      throw new LocalVideoServiceError(
        `Video processing failed: ${error.message}`,
        error,
        'processing'
      );
    }
  }

  /**
   * Build motion prompt based on motion type
   */
  private buildMotionPrompt(motionType: 'gentle' | 'dynamic' | 'fashion_show'): string {
    const basePrompt = AIServiceConfig.PROMPTS.VIDEO_GENERATION;

    switch (motionType) {
      case 'gentle':
        return `${basePrompt} Gentle, subtle movements with natural breathing and slight pose adjustments. Soft, elegant motion that maintains the fashion look.`;
      case 'dynamic':
        return `${basePrompt} Dynamic, confident movements with walking motion and expressive gestures. Energetic but fashionable presentation.`;
      case 'fashion_show':
        return `${basePrompt} Professional runway-style movement with confident walking, pose transitions, and fashion model gestures. High-fashion presentation.`;
      default:
        return basePrompt;
    }
  }

  /**
   * Get quality settings based on level
   */
  private getQualitySettings(qualityLevel: 'standard' | 'high' | 'ultra') {
    const baseSettings = AIServiceConfig.MODEL_SETTINGS.VIDEO_GENERATION;

    switch (qualityLevel) {
      case 'ultra':
        return {
          ...baseSettings,
          aspect_ratio: '9:16',
          fps: 30
        };
      case 'high':
        return baseSettings;
      case 'standard':
        return {
          ...baseSettings,
          aspect_ratio: '9:16',
          fps: 24
        };
      default:
        return baseSettings;
    }
  }

  /**
   * Validate video generation request
   */
  private validateVideoRequest(request: VideoGenerationRequest): void {
    if (!request.userId) {
      throw new LocalVideoServiceError('User ID is required');
    }

    if (!request.tryOnResultId && !request.imageUrl) {
      throw new LocalVideoServiceError('Either try-on result ID or image URL is required');
    }

    if (request.duration && (request.duration < 1 || request.duration > 10)) {
      throw new LocalVideoServiceError('Video duration must be between 1-10 seconds');
    }
  }

  /**
   * Get user's video results
   */
  async getVideoResults(userId: string, limit: number = 20): Promise<any[]> {
    try {
      // Get video generation records from processing metadata
      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('user_id', userId)
        .not('result_video_url', 'is', null)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        throw new LocalVideoServiceError(
          `Failed to retrieve video results: ${error.message}`,
          error
        );
      }

      return data || [];
    } catch (error) {
      console.error('❌ Failed to get video results:', error);
      throw new LocalVideoServiceError(
        `Failed to retrieve video results: ${error.message}`,
        error
      );
    }
  }

  /**
   * Get specific video result
   */
  async getVideoResult(videoResultId: string, userId?: string): Promise<any | null> {
    try {
      let query = supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('id', videoResultId)
        .not('result_video_url', 'is', null);

      // Add user filter if provided for security
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query.single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null; // Not found
        }
        throw new LocalVideoServiceError(
          `Failed to fetch video result: ${error.message}`,
          error
        );
      }

      return data;
    } catch (error) {
      console.error('❌ Failed to get video result:', error);
      throw new LocalVideoServiceError(
        `Failed to retrieve video result: ${error.message}`,
        error
      );
    }
  }

  /**
   * Health check for video service
   */
  async healthCheck(): Promise<boolean> {
    try {
      const falHealthy = await this.falService.healthCheck();
      const dataHealthy = await this.dataService.healthCheck();

      return falHealthy && dataHealthy;
    } catch (error) {
      console.warn('⚠️ Video service health check failed:', error.message);
      return false;
    }
  }
}

// Import supabase (needed for video result queries)
import { supabase } from '../../../lib/supabase';
