import { supabase } from '../supabase';
import { createClient } from '@supabase/supabase-js';
import * as FileSystem from 'expo-file-system/legacy';

interface EdgeFunctionError {
  message: string;
  code?: string;
  details?: any;
}

interface AvatarCreationParams {
  imageUri: string;
  sidePhotoUrl?: string;
  backPhotoUrl?: string;
  facePhotoUrl?: string;
  userId: string;
  gender?: 'male' | 'female';
  uploadedImageUrl?: string;
  avatarSourceAnalysis?: AvatarSourceAnalysis;
}

interface AvatarCreationResult {
  avatarId: string;
  avatarUrl: string;
  backgroundRemovedUrl: string;
  processingTime: number;
  status: 'processing' | 'completed' | 'failed';
  avatarSourceAnalysis?: AvatarSourceAnalysis;
  resolvedPromptGender?: 'male' | 'female' | 'neutral';
}

export interface AvatarSourceAnalysis {
  image_quality: 'pass' | 'warn' | 'fail';
  detected_presentation: 'masculine' | 'feminine' | 'androgynous' | 'unknown';
  confidence: number;
  person_count: number;
  face_visible: boolean;
  full_body_visible: boolean;
  lighting: 'good' | 'dim' | 'harsh' | 'unknown';
  pose_quality: 'good' | 'usable' | 'bad' | 'unknown';
  background_quality: 'clean' | 'busy' | 'unknown';
  recommend_reupload: boolean;
  reupload_reason: string | null;
  strengths?: string[];
  issues?: string[];
}

export interface AvatarSourceAnalysisResult {
  avatarSourceAnalysis: AvatarSourceAnalysis;
  resolvedPromptGender: 'male' | 'female' | 'neutral';
  profileGender: string | null;
  avatarAnalysisModel: string;
  sourceImageUrl: string;
}

interface VirtualTryOnParams {
  avatarId: string;
  avatarUrl?: string;
  clothingItems: Array<{
    category: string;
    imageUrl?: string;
    image?: string;
    name: string;
    itemId: string;
    brand?: string;
    price?: string | number;
  }>;
  clothingItemData?: {
    items?: Array<{
      itemId: string;
      category: string;
      name: string;
      imageUrl: string;
      brand?: string;
      price?: string;
    }>;
    totalItems?: number;
    categories?: string[];
    processingSettings?: {
      qualityLevel?: string;
      outputFormat?: string;
      generateVideo?: boolean;
      videoLength?: number;
      aspectRatio?: string;
    };
  };
  tryonSettings?: {
    qualityLevel?: string;
    outputFormat?: string;
    autoCreateAvatar?: boolean;
  };
  userId: string;
  generateVideo?: boolean;
  videoLength?: number;
  aspectRatio?: string;
  qualityLevel?: string;
}

interface VirtualTryOnResult {
  tryOnId: string;
  resultImageUrl: string;
  resultVideoUrl?: string;
  processingTime: number;
  status: 'processing' | 'completed' | 'failed';
  // Enhanced progress tracking
  progressPercentage?: number;
  currentStep?: string;
  qualityScore?: number;
  errorMessage?: string;
  metadata?: any;
}

class SupabaseEdgeFunctionService {
  private async callEdgeFunction(functionName: string, data: any): Promise<any> {
    try {
      // Force refresh session to ensure we have valid auth token
      const { data: { session }, error: sessionError } = await supabase.auth.refreshSession();
      if (sessionError || !session?.user) {
        console.error('Edge function session refresh error:', sessionError);
        throw new Error('Please sign in to use this feature');
      }

      console.log(`Calling edge function ${functionName} for user:`, session.user.id);

      const { data: result, error } = await supabase.functions.invoke(functionName, {
        body: data,
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (error) {
        console.error(`Edge function ${functionName} error:`, error);
        throw error;
      }

      console.log(`Edge function ${functionName} result:`, result);
      return result;
    } catch (error) {
      console.error(`Failed to call edge function ${functionName}:`, error);
      throw error;
    }
  }

  private async uploadImageToSupabase(imageUri: string, fileName: string): Promise<string> {
    try {
      // Force refresh session to ensure we have valid auth token
      const { data: { session }, error: sessionError } = await supabase.auth.refreshSession();
      if (sessionError || !session?.user) {
        console.error('Session refresh error:', sessionError);
        throw new Error('Please sign in to use this feature');
      }

      console.log('Starting upload for user:', session.user.id);
      console.log('Image URI:', imageUri);
      console.log('File name:', fileName);

      // For React Native, we need to handle file uploads differently
      // Create FormData for the upload
      const formData = new FormData();
      
      // In React Native, we can append the file directly using the URI
      formData.append('file', {
        uri: imageUri,
        type: 'image/jpeg',
        name: fileName,
      } as any);

      // Use user ID in path for RLS policy compliance
      const filePath = `${session.user.id}/avatars/${fileName}`;
      console.log('Upload path:', filePath);
      
      // Create a new supabase client instance with explicit auth token
      const authenticatedSupabase = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
        {
          global: {
            headers: {
              'Authorization': `Bearer ${session.access_token}`,
            }
          }
        }
      );

      // For React Native, we need to read the file as ArrayBuffer first
      const response = await fetch(imageUri);
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.statusText}`);
      }
      
      const arrayBuffer = await response.arrayBuffer();
      console.log('File size:', arrayBuffer.byteLength, 'bytes');

      // Detect content type from file extension or default to jpeg
      const contentType = imageUri.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg';
      
      const { data, error } = await authenticatedSupabase.storage
        .from('avatars')
        .upload(filePath, arrayBuffer, {
          contentType: contentType,
          upsert: true, // Allow overwriting existing files
          metadata: {
            userId: session.user.id,
            uploadedAt: new Date().toISOString()
          }
        });

      if (error) {
        console.error('Storage upload error details:', error);
        throw new Error(`Upload failed: ${error.message}`);
      }

      console.log('Upload successful:', data);

      // Get public URL (avatars bucket is public, so this will be a real public URL)
      const { data: { publicUrl } } = authenticatedSupabase.storage
        .from('avatars')
        .getPublicUrl(data.path);

      console.log('Generated public URL:', publicUrl);
      return publicUrl;
    } catch (error) {
      console.error('Supabase upload error:', error);
      
      // Provide more specific error messages
      if (error instanceof Error) {
        if (error.message.includes('not found')) {
          throw new Error('Storage bucket not found. Please contact support.');
        } else if (error.message.includes('permission') || error.message.includes('authorization')) {
          throw new Error('Permission denied. Please sign in and try again.');
        } else if (error.message.includes('size')) {
          throw new Error('Image file is too large. Please use a smaller image.');
        }
      }
      
      throw error;
    }
  }

  /**
   * Create avatar using the Gemini image generation edge function
   */
  async analyzeAvatarSource(params: { imageUri: string; userId: string }): Promise<AvatarSourceAnalysisResult> {
    console.log('🔎 Analyzing avatar source image via Gemini Edge Function');

    const { data: { session } } = await supabase.auth.getSession();
    const fileName = `avatar-source-${params.userId}-${Date.now()}.jpg`;
    const publicUrl = await this.uploadImageToSupabase(params.imageUri, fileName);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/gemini-virtual-tryon`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        operation: 'analyze_avatar_source',
        userId: params.userId,
        userPhotoUrl: publicUrl,
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Avatar source analysis error:', errorText);
      throw new Error(`Avatar source analysis failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error(result.error || result.data?.error || 'Avatar source analysis failed');
    }

    return {
      ...result.data,
      sourceImageUrl: publicUrl,
    };
  }

  async createAvatar(params: AvatarCreationParams): Promise<AvatarCreationResult> {
    try {
      const startTime = Date.now();

      console.log('🚀 Creating avatar via Gemini Edge Function (gemini-virtual-tryon)');

      // Get current session for authentication
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      // Upload image to Storage first and get public URL (like try-on does)
      console.log('📤 Preparing avatar source image...');
      const fileName = `avatar-source-${params.userId}-${Date.now()}.jpg`;
      const publicUrl = params.uploadedImageUrl || await this.uploadImageToSupabase(params.imageUri, fileName);
      console.log('✅ Image uploaded to Storage:', publicUrl);

      // Payload for Gemini edge function
      const edgeFunctionPayload = {
        operation: 'create_avatar',
        userId: params.userId,
        userPhotoUrl: publicUrl, // Send Storage URL (NOT base64)
        sidePhotoUrl: params.sidePhotoUrl,
        backPhotoUrl: params.backPhotoUrl,
        facePhotoUrl: params.facePhotoUrl,
        avatarSourceAnalysis: params.avatarSourceAnalysis,
      };

      console.log('📤 Calling gemini-virtual-tryon Edge Function');

      // Prepare headers with authentication if available
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      // Add authorization header if we have a session
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
        console.log('🔐 Using authenticated request');
      } else {
        console.log('⚠️ No session available, making unauthenticated request (anonymous mode)');
      }

      // Call Gemini edge function
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/gemini-virtual-tryon`, {
        method: 'POST',
        headers,
        body: JSON.stringify(edgeFunctionPayload)
      });

      console.log('📊 Gemini Avatar Response Status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Gemini Avatar Error:', errorText);
        throw new Error(`Gemini avatar creation failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const result = await response.json();
      console.log('✅ Gemini Avatar Success:', result);

      if (!result.success) {
        throw new Error(result.error || result.data?.error || 'Gemini avatar creation failed');
      }

      const processingTime = Date.now() - startTime;
      const resultData = result.data || {};
      const avatarId = resultData.avatarId || result.avatarId;
      const avatarUrl = resultData.avatarUrl || result.avatarUrl;

      return {
        avatarId,
        avatarUrl,
        backgroundRemovedUrl: avatarUrl, // Gemini returns final avatar URL
        processingTime: result.processingTime || resultData.processingTime || processingTime,
        status: 'completed',
        avatarSourceAnalysis: resultData.avatarSourceAnalysis,
        resolvedPromptGender: resultData.resolvedPromptGender,
      };

    } catch (error) {
      console.error('❌ Gemini avatar creation failed:', error);
      throw error;
    }
  }

  /**
   * Perform virtual try-on using the active Supabase Edge Function path.
   */
  async performVirtualTryOn(params: VirtualTryOnParams): Promise<VirtualTryOnResult> {
    try {
      const startTime = Date.now();
      
      console.log('🎬 Starting virtual try-on with avatar creation pattern');

      // Get current session for authentication (same as avatar creation)
      // Allow both authenticated and anonymous users
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        console.warn('Session error (will continue as anonymous):', sessionError);
        // Don't throw error - continue as anonymous user
      }

      // Validate clothing items
      if (!params.clothingItems || params.clothingItems.length === 0) {
        throw new Error('No clothing items selected for try-on');
      }

      // First, create a try-on record in Supabase to get the ID
      const { data: tryOnRecord, error: recordError } = await supabase
        .from('virtual_tryon_results')
        .insert({
          user_id: params.userId,
          avatar_id: params.avatarId,
          processing_status: 'pending',
          // Use clothing_item_data (JSONB) column that exists in schema
          clothing_item_data: {
            items: params.clothingItems.map(item => ({
              itemId: item.itemId || `item_${Date.now()}`,
              category: item.category || 'top',
              name: item.name || 'Clothing Item',
              imageUrl: item.imageUrl || item.image,
              brand: item.brand || 'Unknown Brand',
              price: item.price || '$0.00'
            })),
            totalItems: params.clothingItems.length,
            processingSettings: {
              qualityLevel: params.qualityLevel || 'high',
              outputFormat: params.tryonSettings?.outputFormat || 'image'
            }
          },
          created_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (recordError || !tryOnRecord) {
        console.error('Failed to create try-on record:', recordError);
        throw new Error('Failed to initialize try-on process');
      }

      const tryOnRecordId = tryOnRecord.id;
      console.log('✅ Created try-on record:', tryOnRecordId);

      // Prepare payload for the active Edge Function contract.
      const clothingItemsForPayload = params.clothingItems.slice(0, 3).map((item, index) => ({
        itemId: item.itemId || `item_${index + 1}_${Date.now()}`,
        category: item.category || 'top',
        name: item.name || 'Clothing Item',
        imageUrl: item.imageUrl || item.image,
        brand: item.brand || 'Fashion Brand',
        price: typeof item.price === 'string' ? item.price : `$${item.price || '0.00'}`
      }));

      const edgeFunctionPayload = {
        userId: params.userId,
        avatarId: params.avatarId,
        avatarUrl: params.avatarUrl,
        clothingItems: clothingItemsForPayload,
        clothingItemData: {
          items: clothingItemsForPayload,
          totalItems: clothingItemsForPayload.length,
          categories: Array.from(new Set(clothingItemsForPayload.map(item => item.category))),
          processingSettings: {
            qualityLevel: params.qualityLevel || 'high',
            outputFormat: params.tryonSettings?.outputFormat || 'image',
            generateVideo: params.generateVideo || false,
            videoLength: params.videoLength || 5,
            aspectRatio: params.aspectRatio || '9:16'
          }
        },
        tryonSettings: {
          qualityLevel: params.qualityLevel || 'high',
          outputFormat: params.tryonSettings?.outputFormat || 'image',
          autoCreateAvatar: params.tryonSettings?.autoCreateAvatar || false
        },
        tryOnRecordId: tryOnRecordId,
        executionId: `tryon_fal_${params.userId}_${Date.now()}`,
        timestamp: new Date().toISOString(),
        isAnonymous: !session?.user
      };

      console.log('📤 Calling Virtual Try-On Edge Function with authentication');

      // Prepare headers with authentication (same as avatar creation)
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
      };

      // Add authorization header if we have a session
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
        console.log('🔐 Using authenticated request');
      } else {
        console.log('👤 No session available, using anonymous mode');
        // For anonymous users, use anon key as authorization too
        headers['Authorization'] = `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!}`;
      }

      // Call edge function directly (same pattern as avatar creation)
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/virtual-tryon`, {
        method: 'POST',
        headers,
        body: JSON.stringify(edgeFunctionPayload)
      });

      console.log('📊 Edge Function Response Status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Edge Function Error:', errorText);
        throw new Error(`Edge function failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const result = await response.json();
      const processingTime = (Date.now() - startTime) / 1000;

      console.log('✅ Virtual try-on started successfully:', result);

      return {
        tryOnId: tryOnRecordId, // Use our created record ID
        resultImageUrl: '',
        resultVideoUrl: '',
        processingTime,
        status: 'processing'
      };
    } catch (error) {
      console.error('❌ Virtual try-on failed:', error);
      throw new Error(`Failed to start virtual try-on: ${error.message}`);
    }
  }

  /**
   * Check avatar processing status
   */
  async checkAvatarStatus(avatarId: string): Promise<AvatarCreationResult | null> {
    try {
      // Handle mock avatars (created in mock mode)
      if (avatarId.startsWith('avatar_')) {
        console.log('Mock avatar status check - returning completed');
        return {
          avatarId,
          avatarUrl: '', // Would be set from storage
          backgroundRemovedUrl: '',
          processingTime: 0,
          status: 'completed'
        };
      }

      // Get current session
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        console.error('Session error:', sessionError);
        return null;
      }
      
      if (!session?.user) {
        console.error('No authenticated session for avatar status check');
        return null;
      }

      console.log(`🔍 Checking avatar status: ${avatarId} for user: ${session.user.id}`);

      // FIXED: Use the authenticated client with proper headers
      const authenticatedSupabase = supabase;
      
      // Query with explicit user context for RLS
      const { data: avatar, error } = await authenticatedSupabase
        .from('user_avatars')
        .select('id, processing_status, avatar_url, original_image_url, background_removed_url, created_at, updated_at')
        .eq('id', avatarId)
        .eq('user_id', session.user.id)
        .maybeSingle(); // Use maybeSingle() instead of single() to handle not found gracefully

      if (error) {
        console.error('Avatar status check error:', error);
        return null;
      }

      if (!avatar) {
        console.log('No avatar found for ID:', avatarId);
        return null;
      }

      console.log(`✅ Avatar found: ${avatar.processing_status} (${avatar.id})`);

      return {
        avatarId: avatar.id,
        avatarUrl: avatar.avatar_url || avatar.original_image_url || '',
        backgroundRemovedUrl: avatar.background_removed_url || '',
        processingTime: 0,
        status: avatar.processing_status as 'processing' | 'completed' | 'failed'
      };
    } catch (error) {
      console.error('Failed to check avatar status:', error);
      return null;
    }
  }

  /**
   * Check try-on processing status with detailed progress tracking
   */
  async checkTryOnStatus(tryOnId: string): Promise<VirtualTryOnResult | null> {
    try {
      // Get current user to satisfy RLS policies
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        console.error('No authenticated user for try-on status check');
        return null;
      }

      console.log(`🔍 Checking try-on status: ${tryOnId} for user: ${user.id}`);

      const { data: tryOn, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('id', tryOnId)
        .eq('user_id', user.id)
        .maybeSingle(); // Use maybeSingle() for graceful handling

      if (error) {
        console.error('Try-on status check error:', error);
        return null;
      }

      if (!tryOn) {
        console.log('No try-on result found for ID:', tryOnId);
        return null;
      }

      // Calculate progress percentage based on processing metadata
      let progressPercentage = 0;
      let currentStep = 'initializing';
      
      const processingMetadata = tryOn.processing_metadata;
      const steps = processingMetadata
        && typeof processingMetadata === 'object'
        && !Array.isArray(processingMetadata)
        && processingMetadata.steps
        && typeof processingMetadata.steps === 'object'
        && !Array.isArray(processingMetadata.steps)
          ? processingMetadata.steps
          : null;

      if (steps) {
        
        if (steps.avatar_validation === 'completed') progressPercentage = 25;
        if (steps.fal_tryon_processing === 'completed') progressPercentage = 60;
        if (steps.video_generation === 'completed') progressPercentage = 85;
        if (steps.database_save === 'completed') progressPercentage = 100;
        
        // Determine current step
        if (steps.database_save === 'completed') currentStep = 'completed';
        else if (steps.video_generation === 'processing') currentStep = 'generating_video';
        else if (steps.fal_tryon_processing === 'processing') currentStep = 'processing_image';
        else if (steps.avatar_validation === 'completed') currentStep = 'processing_image';
        else currentStep = 'validating_avatar';
      } else if (tryOn.created_at && tryOn.processing_status === 'processing') {
        // Time-based estimation fallback (realistic progress indication)
        const elapsedMinutes = (Date.now() - new Date(tryOn.created_at).getTime()) / 60000;
        console.log(`⏱️ Time-based progress: ${elapsedMinutes.toFixed(1)} minutes elapsed`);
        
        // Virtual try-on typically takes 2-5 minutes, so we estimate progress accordingly
        if (elapsedMinutes < 0.5) {
          progressPercentage = 5; // Starting processing
          currentStep = 'initializing';
        } else if (elapsedMinutes < 1) {
          progressPercentage = 15; // Avatar validation
          currentStep = 'validating_avatar';
        } else if (elapsedMinutes < 2.5) {
          progressPercentage = Math.min(65, 15 + (elapsedMinutes - 1) * 30); // Main processing
          currentStep = 'processing_image';
        } else if (elapsedMinutes < 4) {
          progressPercentage = Math.min(90, 65 + (elapsedMinutes - 2.5) * 15); // Finalizing
          currentStep = 'finalizing_result';
        } else {
          progressPercentage = 95; // Almost done (but not 100% until actually completed)
          currentStep = 'finalizing_result';
        }
        
        console.log(`📊 Calculated progress: ${progressPercentage}% (${currentStep})`);
      } else {
        // Basic status-based progress (final fallback)
        if (tryOn.processing_status === 'processing') {
          progressPercentage = 50;
          currentStep = 'processing_image';
        } else if (tryOn.processing_status === 'completed') {
          progressPercentage = 100;
          currentStep = 'completed';
        } else if (tryOn.processing_status === 'failed') {
          progressPercentage = 0;
          currentStep = 'failed';
        } else {
          // Status is 'pending' - show minimal progress to indicate activity
          progressPercentage = 5;
          currentStep = 'initializing';
        }
      }

      console.log(`📊 Try-on progress: ${progressPercentage}% (${currentStep})`);

      return {
        tryOnId: tryOn.id,
        resultImageUrl: tryOn.result_image_url || '',
        resultVideoUrl: tryOn.result_video_url || '',
        processingTime: tryOn.processing_time_seconds || 0,
        status: tryOn.processing_status as 'processing' | 'completed' | 'failed',
        // Enhanced progress tracking
        progressPercentage,
        currentStep,
        qualityScore: tryOn.quality_score,
        errorMessage: tryOn.error_message,
        metadata: tryOn.processing_metadata
      };
    } catch (error) {
      console.error('Failed to check try-on status:', error);
      return null;
    }
  }

  /**
   * Get user's avatars from Supabase (excludes default models)
   */
  async getUserAvatars(userId: string): Promise<any[]> {
    try {
      const { data: avatars, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', userId)
        .eq('processing_status', 'completed')  // Only show completed avatars
        // Some legacy avatars were created before is_default_model defaulted to false
        // so include rows where the flag is either false or null.
        .or('is_default_model.eq.false,is_default_model.is.null')  // Exclude only actual default models
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(4);  // Limit to last 4 created

      if (error) {
        throw error;
      }

      return avatars || [];
    } catch (error) {
      console.error('Failed to get user avatars:', error);
      return [];
    }
  }

  /**
   * Get ALL user's avatars from Supabase (no limit)
   * Used for "View All Avatars" modal to show complete history
   */
  async getAllUserAvatars(userId: string): Promise<any[]> {
    try {
      const { data: avatars, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', userId)
        .eq('processing_status', 'completed')  // Only show completed avatars
        .order('created_at', { ascending: false });  // No limit - get all avatars

      if (error) {
        throw error;
      }

      return avatars || [];
    } catch (error) {
      console.error('Failed to get all user avatars:', error);
      return [];
    }
  }

  /**
   * Get user's try-on results from Supabase
   */
  async getUserTryOnResults(userId: string): Promise<any[]> {
    try {
      const { data: results, error } = await supabase
        .from('virtual_tryon_results')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      return results || [];
    } catch (error) {
      console.error('Failed to get try-on results:', error);
      return [];
    }
  }

  /**
   * Set primary avatar for user
   */
  async setPrimaryAvatar(userId: string, avatarId: string): Promise<boolean> {
    try {
      // Reset all avatars to non-primary
      await supabase
        .from('user_avatars')
        .update({ is_primary: false })
        .eq('user_id', userId);

      // Set selected avatar as primary
      const { error } = await supabase
        .from('user_avatars')
        .update({ is_primary: true })
        .eq('id', avatarId)
        .eq('user_id', userId);

      return !error;
    } catch (error) {
      console.error('Failed to set primary avatar:', error);
      return false;
    }
  }

  /**
   * Delete avatar and its files
   */
  async deleteAvatar(userId: string, avatarId: string): Promise<boolean> {
    try {
      // Get avatar details first
      const { data: avatar, error: getError } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('id', avatarId)
        .eq('user_id', userId)
        .single();

      if (getError || !avatar) {
        return false;
      }

      // Delete avatar record. Request the deleted rows back so we can confirm a row
      // was ACTUALLY removed — an RLS policy that blocks DELETE returns no error but
      // deletes zero rows, which would otherwise look like a false success.
      const { data: deletedRows, error: deleteError } = await supabase
        .from('user_avatars')
        .delete()
        .eq('id', avatarId)
        .eq('user_id', userId)
        .select('id');

      if (deleteError) {
        console.error('Avatar delete failed:', deleteError.message);
        return false;
      }
      if (!deletedRows || deletedRows.length === 0) {
        console.error('Avatar delete affected 0 rows — likely an RLS DELETE policy blocking it:', avatarId);
        return false;
      }
      return true;
    } catch (error) {
      console.error('Failed to delete avatar:', error);
      return false;
    }
  }

  /**
   * Poll for processing completion (useful for UI updates)
   */
  async pollProcessingStatus(
    type: 'avatar' | 'tryon',
    id: string,
    onUpdate: (status: any) => void,
    maxAttempts: number = 20 // Reduced from 60 - should complete within 1 minute max
  ): Promise<void> {
    // Handle mock avatars - no need to poll, they're already complete
    if (type === 'avatar' && id.startsWith('avatar_')) {
      console.log('Mock avatar detected - skipping polling');
      const mockResult = {
        avatarId: id,
        avatarUrl: '',
        backgroundRemovedUrl: '',
        processingTime: 0,
        status: 'completed'
      };
      onUpdate(mockResult);
      return;
    }

    let attempts = 0;
    const poll = async () => {
      attempts++;
      console.log(`🔄 Polling attempt ${attempts}/${maxAttempts} for ${type} ${id}`);
      
      const status = type === 'avatar' 
        ? await this.checkAvatarStatus(id)
        : await this.checkTryOnStatus(id);

      console.log(`📊 Poll result:`, status);

      if (status) {
        onUpdate(status);
        
        if (status.status === 'completed' || status.status === 'failed') {
          console.log(`✅ Polling complete. Final status: ${status.status}`);
          return;
        }
      }

      if (attempts >= maxAttempts) {
        console.log(`⏰ Polling timeout after ${maxAttempts} attempts`);
        onUpdate({
          avatarId: id,
          status: 'timeout',
          message: 'Processing timed out. Please check the Supabase Edge Function logs.'
        });
        return;
      }

      // Poll every 2 seconds - faster feedback for better UX
      setTimeout(poll, 2000);
    };

    poll();
  }

  /**
   * Subscribe to real-time updates for processing status
   */
  subscribeToAvatarUpdates(avatarId: string, onUpdate: (payload: any) => void) {
    return supabase
      .channel(`avatar-${avatarId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_avatars',
          filter: `id=eq.${avatarId}`,
        },
        onUpdate
      )
      .subscribe();
  }

  /**
   * Subscribe to real-time updates for try-on processing
   */
  subscribeToTryOnUpdates(tryOnId: string, onUpdate: (payload: any) => void) {
    return supabase
      .channel(`tryon-${tryOnId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'virtual_tryon_results',
          filter: `id=eq.${tryOnId}`,
        },
        onUpdate
      )
      .subscribe();
  }
}

export const supabaseEdgeFunctionService = new SupabaseEdgeFunctionService();
export type { AvatarCreationParams, AvatarCreationResult, VirtualTryOnParams, VirtualTryOnResult }; 
