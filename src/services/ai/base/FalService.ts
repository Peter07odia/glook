/**
 * FAL.ai Service
 * Core service for all fal.ai API interactions with authentication, polling, and error handling
 */

import { AIServiceConfig } from './ServiceConfig';

export interface FalRequest {
  endpoint: string;
  input: Record<string, any>;
  progressCallback?: (progress: number) => void;
  timeout?: number;
}

export interface FalResponse {
  images?: Array<{ url: string; width: number; height: number }>;
  image?: { url: string } | string;
  video?: { url: string };
  url?: string;
  status?: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  queue_position?: number;
  progress?: number;
  request_id?: string;
  error?: any;
  seed?: number;
  inference_steps?: number;
  guidance_scale?: number;
}

export interface ProcessingResult {
  imageUrl?: string;
  videoUrl?: string;
  requestId: string;
  seed?: number;
  processingTime: number;
  qualityMetrics: {
    score: number;
    width: number;
    height: number;
  };
  metadata: Record<string, any>;
}

export class FalServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public statusCode?: number
  ) {
    super(message);
    this.name = 'FalServiceError';
  }
}

export class FalService {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly queueUrl: string;

  constructor() {
    this.apiKey = AIServiceConfig.FAL_API_KEY;
    this.baseUrl = AIServiceConfig.FAL_BASE_URL;
    this.queueUrl = AIServiceConfig.FAL_QUEUE_URL;

    if (!this.apiKey) {
      throw new FalServiceError('FAL_API_KEY not configured');
    }
  }

  /**
   * Submit request to FAL.ai with automatic polling for async requests
   */
  async submitRequest<T extends ProcessingResult>(params: FalRequest): Promise<T> {
    const startTime = Date.now();
    const requestId = AIServiceConfig.generateRequestId('fal');

    try {
      console.log(`🚀 FAL.ai Request: ${params.endpoint}`, {
        requestId,
        input: this.sanitizeLogInput(params.input)
      });

      // Step 1: Submit initial request
      const response = await this.makeRequest(params.endpoint, params.input);

      // Step 2: Handle immediate response
      if (response.status === 'COMPLETED' || (!response.status && response.images)) {
        return this.processCompletedResult(response, requestId, startTime);
      }

      // Step 3: Handle async processing
      if (response.status === 'IN_QUEUE' || response.status === 'IN_PROGRESS') {
        return await this.pollForCompletion(
          response.request_id || requestId,
          params.progressCallback,
          params.timeout || AIServiceConfig.TIMEOUTS.AVATAR_CREATION,
          startTime
        );
      }

      // Step 4: Handle failed status
      if (response.status === 'FAILED') {
        throw new FalServiceError(
          `Request failed: ${JSON.stringify(response.error || 'Unknown error')}`,
          response.error
        );
      }

      // Step 5: Handle unexpected response format
      return this.processCompletedResult(response, requestId, startTime);

    } catch (error) {
      console.error('❌ FAL.ai Request Failed:', {
        requestId,
        endpoint: params.endpoint,
        error: error.message
      });

      if (error instanceof FalServiceError) {
        throw error;
      }

      throw new FalServiceError(
        `FAL.ai request failed: ${error.message}`,
        error,
        error.status
      );
    }
  }

  /**
   * Make HTTP request to FAL.ai API
   */
  private async makeRequest(endpoint: string, input: Record<string, any>): Promise<FalResponse> {
    const url = `${this.baseUrl}/${endpoint}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Key ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(input)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new FalServiceError(
        `HTTP ${response.status}: ${errorText}`,
        { status: response.status, body: errorText },
        response.status
      );
    }

    return await response.json();
  }

  /**
   * Poll for completion of async request
   */
  private async pollForCompletion<T extends ProcessingResult>(
    requestId: string,
    progressCallback?: (progress: number) => void,
    timeout: number = AIServiceConfig.TIMEOUTS.AVATAR_CREATION,
    startTime: number = Date.now()
  ): Promise<T> {
    const pollInterval = AIServiceConfig.POLLING.INTERVAL;
    const maxAttempts = Math.floor(timeout / pollInterval);
    let attempts = 0;

    console.log(`⏳ Polling for completion: ${requestId}`);

    while (attempts < maxAttempts) {
      try {
        await this.wait(pollInterval);
        attempts++;

        const result = await this.checkRequestStatus(requestId);

        // Update progress
        if (progressCallback && result.progress !== undefined) {
          progressCallback(result.progress);
        } else if (progressCallback) {
          // Estimate progress based on time elapsed
          const estimatedProgress = Math.min(
            90,
            Math.floor((attempts / maxAttempts) * 100)
          );
          progressCallback(estimatedProgress);
        }

        // Check completion status
        if (result.status === 'COMPLETED' || (!result.status && result.images)) {
          console.log(`✅ FAL.ai Request Completed: ${requestId}`);
          return this.processCompletedResult(result, requestId, startTime);
        }

        if (result.status === 'FAILED') {
          throw new FalServiceError(
            `Request failed during processing: ${JSON.stringify(result.error || 'Unknown error')}`,
            result.error
          );
        }

        // Log progress periodically
        if (attempts % 10 === 0) {
          console.log(`⏳ Still processing: ${requestId}, attempt ${attempts}/${maxAttempts}`);
        }

      } catch (error) {
        if (error instanceof FalServiceError) {
          throw error;
        }

        // Continue polling on network errors
        console.warn(`⚠️ Polling error for ${requestId}:`, error.message);

        if (attempts > maxAttempts * 0.8) {
          throw new FalServiceError(`Polling failed: ${error.message}`, error);
        }
      }
    }

    throw new FalServiceError(
      `Request timeout after ${timeout}ms - processing took too long`,
      { requestId, attempts }
    );
  }

  /**
   * Check status of async request
   */
  private async checkRequestStatus(requestId: string): Promise<FalResponse> {
    const url = `${this.queueUrl}/requests/${requestId}/status`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Key ${this.apiKey}`
      }
    });

    if (!response.ok) {
      throw new Error(`Status check failed: HTTP ${response.status}`);
    }

    return await response.json();
  }

  /**
   * Process completed result and extract relevant data
   */
  private processCompletedResult<T extends ProcessingResult>(
    response: FalResponse,
    requestId: string,
    startTime: number
  ): T {
    const processingTime = Date.now() - startTime;

    // Extract image URL
    let imageUrl: string | undefined;
    if (response.images && response.images.length > 0) {
      imageUrl = response.images[0].url;
    } else if (response.image) {
      imageUrl = typeof response.image === 'string' ? response.image : response.image.url;
    } else if (response.url) {
      imageUrl = response.url;
    }

    // Extract video URL
    let videoUrl: string | undefined;
    if (response.video?.url) {
      videoUrl = response.video.url;
    }

    // Calculate quality metrics
    const qualityMetrics = {
      score: this.calculateQualityScore(response),
      width: response.images?.[0]?.width || 512,
      height: response.images?.[0]?.height || 768
    };

    const result: ProcessingResult = {
      imageUrl,
      videoUrl,
      requestId,
      seed: response.seed,
      processingTime,
      qualityMetrics,
      metadata: {
        inferenceSteps: response.inference_steps,
        guidanceScale: response.guidance_scale,
        originalResponse: response
      }
    };

    return result as T;
  }

  /**
   * Calculate quality score based on response metadata
   */
  private calculateQualityScore(response: FalResponse): number {
    let score = 85; // Base score

    // Adjust based on inference steps
    if (response.inference_steps) {
      if (response.inference_steps >= 50) score += 10;
      else if (response.inference_steps >= 30) score += 5;
    }

    // Adjust based on guidance scale
    if (response.guidance_scale) {
      if (response.guidance_scale >= 7 && response.guidance_scale <= 9) score += 5;
    }

    return Math.min(100, Math.max(0, score));
  }

  /**
   * Sanitize input for logging (remove sensitive data)
   */
  private sanitizeLogInput(input: Record<string, any>): Record<string, any> {
    const sanitized = { ...input };

    // Replace image URLs with placeholders for cleaner logs
    if (sanitized.image_url) {
      sanitized.image_url = '[IMAGE_URL]';
    }
    if (sanitized.image_urls) {
      sanitized.image_urls = '[IMAGE_URLS_ARRAY]';
    }

    return sanitized;
  }

  /**
   * Wait for specified duration
   */
  private wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Health check for FAL.ai service
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Use a simple endpoint to check connectivity
      await this.makeRequest('fal-ai/imageutils/rembg', {
        image_url: 'https://via.placeholder.com/256x256/000000/FFFFFF?text=Test'
      });
      return true;
    } catch (error) {
      console.warn('⚠️ FAL.ai health check failed:', error.message);
      return false;
    }
  }
}