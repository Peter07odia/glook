/**
 * AI Data Service
 * Centralized Supabase data operations for all AI services
 */

import { supabase } from '../../../lib/supabase';
import { getCurrentUser } from '../../../lib/supabase';

// Database types
export interface UserAvatar {
  id: string;
  user_id: string;
  avatar_url: string;
  original_image_url?: string;
  processing_metadata?: Record<string, any>;
  quality_score?: number;
  processing_status: 'processing' | 'completed' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface VirtualTryOnResult {
  id: string;
  user_id: string;
  avatar_id?: string;
  clothing_item_data?: Record<string, any>;
  result_image_url?: string;
  result_video_url?: string;
  processing_metadata?: Record<string, any>;
  quality_score?: number;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface AvatarCreationData {
  userId: string;
  originalImageUrl: string;
  avatarUrl: string;
  processingMetadata: Record<string, any>;
  qualityScore: number;
}

export interface TryOnCreationData {
  userId: string;
  avatarId?: string;
  clothingItemData: Record<string, any>;
  resultImageUrl?: string;
  resultVideoUrl?: string;
  processingMetadata: Record<string, any>;
  qualityScore: number;
}

export class AIDataServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public table?: string
  ) {
    super(message);
    this.name = 'AIDataServiceError';
  }
}

export class AIDataService {
  /**
   * Get user's avatars
   */
  async getUserAvatars(userId: string): Promise<UserAvatar[]> {
    try {
      const { data, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', userId)
        .eq('processing_status', 'completed')
        .order('created_at', { ascending: false });

      if (error) {
        throw new AIDataServiceError(
          `Failed to fetch user avatars: ${error.message}`,
          error,
          'user_avatars'
        );
      }

      // The query guarantees completed rows; normalize the generated database
      // shape at this service boundary for the narrower app model.
      return (data ?? []) as unknown as UserAvatar[];
    } catch (error) {
      console.error('❌ Error fetching user avatars:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to fetch avatars: ${error.message}`, error);
    }
  }

  /**
   * Get latest avatar for user
   */
  async getLatestAvatar(userId: string): Promise<UserAvatar | null> {
    try {
      const avatars = await this.getUserAvatars(userId);
      return avatars.length > 0 ? avatars[0] : null;
    } catch (error) {
      console.error('❌ Error fetching latest avatar:', error);
      throw error;
    }
  }

  /**
   * Get specific avatar by ID
   */
  async getAvatarById(avatarId: string, userId?: string): Promise<UserAvatar | null> {
    try {
      let query = supabase
        .from('user_avatars')
        .select('*')
        .eq('id', avatarId)
        .eq('processing_status', 'completed');

      // Add user filter if provided for security
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query.single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null; // Not found
        }
        throw new AIDataServiceError(
          `Failed to fetch avatar: ${error.message}`,
          error,
          'user_avatars'
        );
      }

      return data as unknown as UserAvatar;
    } catch (error) {
      console.error('❌ Error fetching avatar by ID:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to fetch avatar: ${error.message}`, error);
    }
  }

  /**
   * Save avatar creation result
   */
  async saveAvatarResult(data: AvatarCreationData): Promise<string> {
    try {
      const { data: result, error } = await supabase
        .from('user_avatars')
        .insert({
          user_id: data.userId,
          avatar_url: data.avatarUrl,
          original_image_url: data.originalImageUrl,
          processing_metadata: data.processingMetadata,
          quality_score: data.qualityScore,
          status: 'completed',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (error) {
        throw new AIDataServiceError(
          `Failed to save avatar result: ${error.message}`,
          error,
          'user_avatars'
        );
      }

      console.log('✅ Avatar result saved:', result.id);
      return result.id;
    } catch (error) {
      console.error('❌ Error saving avatar result:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to save avatar: ${error.message}`, error);
    }
  }

  /**
   * Get virtual try-on results for user
   */
  async getTryOnResults(userId: string, limit: number = 20): Promise<VirtualTryOnResult[]> {
    try {
      const { data, error } = await supabase
        .from('virtual_tryon_results')
        .select(`
          *,
          user_avatars!avatar_id(avatar_url)
        `)
        .eq('user_id', userId)
        .eq('processing_status', 'completed')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        throw new AIDataServiceError(
          `Failed to fetch try-on results: ${error.message}`,
          error,
          'virtual_tryon_results'
        );
      }

      return (data ?? []) as unknown as VirtualTryOnResult[];
    } catch (error) {
      console.error('❌ Error fetching try-on results:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to fetch try-on results: ${error.message}`, error);
    }
  }

  /**
   * Get specific try-on result by ID
   */
  async getTryOnResultById(tryOnResultId: string, userId?: string): Promise<VirtualTryOnResult | null> {
    try {
      let query = supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('id', tryOnResultId)
        .eq('processing_status', 'completed');

      // Add user filter if provided for security
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query.single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null; // Not found
        }
        throw new AIDataServiceError(
          `Failed to fetch try-on result: ${error.message}`,
          error,
          'virtual_tryon_results'
        );
      }

      return data as unknown as VirtualTryOnResult;
    } catch (error) {
      console.error('❌ Error fetching try-on result by ID:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to fetch try-on result: ${error.message}`, error);
    }
  }

  /**
   * Save virtual try-on result
   */
  async saveTryOnResult(data: TryOnCreationData): Promise<string> {
    try {
      const { data: result, error } = await supabase
        .from('virtual_tryon_results')
        .insert({
          user_id: data.userId,
          avatar_id: data.avatarId,
          clothing_item_data: data.clothingItemData,
          result_image_url: data.resultImageUrl,
          result_video_url: data.resultVideoUrl,
          processing_metadata: data.processingMetadata,
          quality_score: data.qualityScore,
          processing_status: 'completed',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (error) {
        throw new AIDataServiceError(
          `Failed to save try-on result: ${error.message}`,
          error,
          'virtual_tryon_results'
        );
      }

      console.log('✅ Try-on result saved:', result.id);
      return result.id;
    } catch (error) {
      console.error('❌ Error saving try-on result:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to save try-on result: ${error.message}`, error);
    }
  }

  /**
   * Update try-on result with video URL
   */
  async updateTryOnResultWithVideo(tryOnResultId: string, videoUrl: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('virtual_tryon_results')
        .update({
          result_video_url: videoUrl,
          updated_at: new Date().toISOString()
        })
        .eq('id', tryOnResultId);

      if (error) {
        throw new AIDataServiceError(
          `Failed to update try-on result with video: ${error.message}`,
          error,
          'virtual_tryon_results'
        );
      }

      console.log('✅ Try-on result updated with video:', tryOnResultId);
    } catch (error) {
      console.error('❌ Error updating try-on result with video:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to update try-on result: ${error.message}`, error);
    }
  }

  /**
   * Create processing record (for progress tracking)
   */
  async createProcessingRecord(
    type: 'avatar_creation' | 'virtual_tryon' | 'video_generation',
    userId: string,
    metadata?: Record<string, any>
  ): Promise<string> {
    try {
      if (type === 'video_generation' && metadata?.tryOnResultId) {
        const tryOnResultId = metadata.tryOnResultId as string;

        if (!tryOnResultId) {
          throw new AIDataServiceError(
            'Missing try-on result ID for video generation processing record',
            null,
            'virtual_tryon_results'
          );
        }

        const sanitizedMetadata = { ...metadata } as Record<string, any>;
        delete sanitizedMetadata.tryOnResultId;

        const { data: existing, error: fetchError } = await supabase
          .from('virtual_tryon_results')
          .select('processing_metadata')
          .eq('id', tryOnResultId)
          .eq('user_id', userId)
          .maybeSingle();

        if (fetchError) {
          throw new AIDataServiceError(
            `Unable to prepare try-on result for video generation: ${fetchError.message}`,
            fetchError,
            'virtual_tryon_results'
          );
        }

        const existingMetadata = (existing?.processing_metadata ?? {}) as Record<string, any>;
        const mergedMetadata = {
          ...existingMetadata,
          ...sanitizedMetadata,
          video_generation_status: 'processing',
          video_generation_last_started_at: new Date().toISOString(),
        };

        const { error: updateError } = await supabase
          .from('virtual_tryon_results')
          .update({
            processing_metadata: mergedMetadata,
            updated_at: new Date().toISOString(),
          })
          .eq('id', tryOnResultId)
          .eq('user_id', userId);

        if (updateError) {
          throw new AIDataServiceError(
            `Failed to mark try-on result for video generation: ${updateError.message}`,
            updateError,
            'virtual_tryon_results'
          );
        }

        return tryOnResultId;
      }

      const tableName = type === 'avatar_creation' ? 'user_avatars' : 'virtual_tryon_results';

      const insertData = {
        user_id: userId,
        processing_metadata: metadata || {},
        status: type === 'avatar_creation' ? 'processing' : undefined,
        processing_status: type !== 'avatar_creation' ? 'processing' : undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      const { data, error } = await supabase
        .from(tableName)
        .insert(insertData)
        .select('id')
        .single();

      if (error) {
        throw new AIDataServiceError(
          `Failed to create processing record: ${error.message}`,
          error,
          tableName
        );
      }

      return data.id;
    } catch (error) {
      console.error('❌ Error creating processing record:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to create processing record: ${error.message}`, error);
    }
  }

  /**
   * Update processing status
   */
  async updateProcessingStatus(
    type: 'avatar_creation' | 'virtual_tryon' | 'video_generation',
    recordId: string,
    status: 'processing' | 'completed' | 'failed',
    result?: Record<string, any>
  ): Promise<void> {
    try {
      if (type === 'video_generation') {
        const { data: existing, error: fetchError } = await supabase
          .from('virtual_tryon_results')
          .select('processing_metadata')
          .eq('id', recordId)
          .maybeSingle();

        if (fetchError) {
          throw new AIDataServiceError(
            `Failed to load existing metadata for video generation: ${fetchError.message}`,
            fetchError,
            'virtual_tryon_results'
          );
        }

        const existingMetadata = (existing?.processing_metadata ?? {}) as Record<string, any>;
        const mergedMetadata = result?.processing_metadata && typeof result.processing_metadata === 'object'
          ? { ...existingMetadata, ...result.processing_metadata }
          : { ...existingMetadata };

        const statusMetadata = { ...mergedMetadata } as Record<string, any>;
        if (status) {
          statusMetadata.video_generation_status = status;
          if (status === 'completed') {
            statusMetadata.video_generation_last_completed_at = new Date().toISOString();
          }
          if (status === 'failed') {
            statusMetadata.video_generation_last_failed_at = new Date().toISOString();
          }
        }

        const updateData: Record<string, any> = {
          updated_at: new Date().toISOString()
        };

        if (status) {
          updateData.processing_status = status;
        }

        if (result) {
          if (result.result_video_url !== undefined) {
            updateData.result_video_url = result.result_video_url;
          }

          if (result.result_image_url !== undefined) {
            updateData.result_image_url = result.result_image_url;
          }

          if (result.quality_score !== undefined) {
            updateData.quality_score = result.quality_score;
          }
        }

        if (Object.keys(statusMetadata).length > 0) {
          updateData.processing_metadata = statusMetadata;
        }

        const { error: updateError } = await supabase
          .from('virtual_tryon_results')
          .update(updateData)
          .eq('id', recordId);

        if (updateError) {
          throw new AIDataServiceError(
            `Failed to update video generation status: ${updateError.message}`,
            updateError,
            'virtual_tryon_results'
          );
        }

        console.log(`✅ Video generation status updated: ${recordId} -> ${status}`);
        return;
      }

      const tableName = type === 'avatar_creation' ? 'user_avatars' : 'virtual_tryon_results';
      const statusField = type === 'avatar_creation' ? 'status' : 'processing_status';

      const updateData: Record<string, any> = {
        [statusField]: status,
        updated_at: new Date().toISOString()
      };

      if (result) {
        Object.assign(updateData, result);
      }

      const { error } = await supabase
        .from(tableName)
        .update(updateData)
        .eq('id', recordId);

      if (error) {
        throw new AIDataServiceError(
          `Failed to update processing status: ${error.message}`,
          error,
          tableName
        );
      }

      console.log(`✅ Processing status updated: ${recordId} -> ${status}`);
    } catch (error) {
      console.error('❌ Error updating processing status:', error);
      throw error instanceof AIDataServiceError ? error :
        new AIDataServiceError(`Failed to update processing status: ${error.message}`, error);
    }
  }

  /**
   * Get current user safely
   */
  async getCurrentUser(): Promise<{ id: string; email?: string } | null> {
    try {
      const user = await getCurrentUser();
      return user;
    } catch (error) {
      console.warn('⚠️ User not authenticated:', error.message);
      return null;
    }
  }

  /**
   * Health check for database connectivity
   */
  async healthCheck(): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('user_avatars')
        .select('id')
        .limit(1);

      return !error;
    } catch (error) {
      console.warn('⚠️ Database health check failed:', error.message);
      return false;
    }
  }
}
