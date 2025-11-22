import { supabase } from '../lib/supabase';
import { DEFAULT_MODELS, DefaultModel } from '../constants/defaultModels';
import { readAsStringAsync } from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';

type DefaultModelMetadata = {
  bodyType: string;
  name: string;
  description: string;
  isDefaultModel: boolean;
  defaultModelId: string;
  gender?: DefaultModel['gender'];
};

interface DefaultModelAvatar {
  id: string;
  user_id: string;
  avatar_url: string;
  avatar_type: 'generic';
  is_primary: boolean;
  processing_status: 'completed';
  original_image_url: string | null;
  created_at: string;
  updated_at: string;
  quality_score?: number | null;
  metadata?: DefaultModelMetadata | null;
  enhancement_metadata?: DefaultModelMetadata | null;
  defaultModelId?: string | null;
}

class DefaultModelService {
  private uploadedModels: Map<string, string> = new Map();

  private getMetadataFromRecord(record: any): DefaultModelMetadata | undefined {
    return (record?.metadata ?? record?.enhancement_metadata) as DefaultModelMetadata | undefined;
  }

  private normalizeAvatarRecord(record: any): DefaultModelAvatar {
    if (!record) {
      return record as DefaultModelAvatar;
    }

    const metadata = this.getMetadataFromRecord(record) ?? undefined;
    const enhancementMetadata = (record?.enhancement_metadata ?? metadata ?? null) as
      | DefaultModelMetadata
      | null;

    return {
      ...record,
      enhancement_metadata: enhancementMetadata,
      metadata: metadata ?? enhancementMetadata,
      defaultModelId:
        metadata?.defaultModelId ?? enhancementMetadata?.defaultModelId ?? record?.defaultModelId ?? null,
    } as DefaultModelAvatar;
  }

  private buildMetadata(model: DefaultModel): DefaultModelMetadata {
    return {
      bodyType: model.bodyType,
      name: model.name,
      description: model.description,
      isDefaultModel: true,
      defaultModelId: model.id,
      gender: model.gender
    };
  }

  private async createDefaultModelRecord(userId: string, model: DefaultModel): Promise<DefaultModelAvatar | null> {
    try {
      const avatarUrl = await this.uploadDefaultModelToStorage(model);

      const { data: avatarRecord, error } = await supabase
        .from('user_avatars')
        .insert({
          user_id: userId,
          avatar_url: avatarUrl,
          avatar_type: 'generic',
          is_primary: false,
          processing_status: 'completed',
          original_image_url: avatarUrl,
          is_default_model: true, // Explicit flag for database-level filtering
          enhancement_metadata: this.buildMetadata(model)
        })
        .select()
        .single();

      if (error) {
        throw new Error(`Failed to create database record: ${error.message}`);
      }

      const normalized = this.normalizeAvatarRecord(avatarRecord);
      console.log(`✅ Created default model: ${model.name}`);
      return normalized;

    } catch (error) {
      console.error(`❌ Failed to create default model ${model.name}:`, error);
      return null;
    }
  }

  /**
   * Upload a default model image to Supabase storage
   */
  private async uploadDefaultModelToStorage(model: DefaultModel): Promise<string> {
    try {
      // Check if already uploaded
      if (this.uploadedModels.has(model.id)) {
        return this.uploadedModels.get(model.id)!;
      }

      // Load the asset
      const asset = Asset.fromModule(model.localPath);
      await asset.downloadAsync();

      const assetUri = asset.localUri ?? asset.uri;
      if (!assetUri) {
        throw new Error(`Failed to load asset for ${model.name}`);
      }

      // Read file as base64
      const base64 = await readAsStringAsync(assetUri, {
        encoding: 'base64',
      });

      // Convert base64 to ArrayBuffer for upload
      const binaryString = atob(base64);
      const arrayBuffer = new ArrayBuffer(binaryString.length);
      const uint8Array = new Uint8Array(arrayBuffer);
      
      for (let i = 0; i < binaryString.length; i++) {
        uint8Array[i] = binaryString.charCodeAt(i);
      }

      // Upload to Supabase storage
      const fileName = `default-models/${model.id}.png`;
      const { data, error } = await supabase.storage
        .from('avatars')
        .upload(fileName, arrayBuffer, {
          contentType: 'image/png',
          upsert: true
        });

      if (error) {
        throw new Error(`Storage upload failed: ${error.message}`);
      }

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(data.path);

      // Cache the URL
      this.uploadedModels.set(model.id, publicUrl);
      
      console.log(`✅ Uploaded default model ${model.name} to: ${publicUrl}`);
      return publicUrl;

    } catch (error) {
      console.error(`❌ Failed to upload default model ${model.name}:`, error);
      throw error;
    }
  }

  /**
   * Create default model avatar records for a user
   */
  async createDefaultModelsForUser(userId: string): Promise<DefaultModelAvatar[]> {
    try {
      console.log(`🎯 Creating default models for user: ${userId}`);

      const { data: existingModelsRaw, error: existingError } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', userId)
        .eq('avatar_type', 'generic')
        .order('created_at', { ascending: true });

      if (existingError) {
        throw new Error(`Failed to fetch existing default models: ${existingError.message}`);
      }

      const normalizedExisting = (existingModelsRaw ?? []).map(record => this.normalizeAvatarRecord(record));
      const defaultExisting = normalizedExisting.filter(model => {
        const meta = model.metadata ?? model.enhancement_metadata;
        return meta?.isDefaultModel && meta?.defaultModelId;
      });

      const existingDefaultModelIds = new Set(
        defaultExisting
          .map(model => model.defaultModelId || model.metadata?.defaultModelId || null)
          .filter(Boolean) as string[]
      );

      const modelsToCreate = DEFAULT_MODELS.filter(model => !existingDefaultModelIds.has(model.id));

      if (modelsToCreate.length === 0) {
        console.log('✅ User already has all default models');
        return defaultExisting;
      }

      const createdModels: DefaultModelAvatar[] = [];

      for (const model of modelsToCreate) {
        const createdModel = await this.createDefaultModelRecord(userId, model);
        if (createdModel) {
          createdModels.push(createdModel);
        }
      }

      console.log(`✅ Successfully created ${createdModels.length} default models for user`);
      return [...defaultExisting, ...createdModels];

    } catch (error) {
      console.error('❌ Failed to create default models:', error);
      throw error;
    }
  }

  /**
   * Get default models for a user (create them if they don't exist)
   */
  async getDefaultModelsForUser(userId: string): Promise<DefaultModelAvatar[]> {
    try {
      // First try to get existing default models
      const { data: existingModelsRaw, error } = await supabase
        .from('user_avatars')
        .select('*')
        .eq('user_id', userId)
        .eq('avatar_type', 'generic')
        .order('created_at', { ascending: true });

      if (error) {
        throw new Error(`Failed to fetch default models: ${error.message}`);
      }

      const normalizedExisting = (existingModelsRaw ?? []).map(record => this.normalizeAvatarRecord(record));
      const defaultModels = normalizedExisting.filter(model => {
        const meta = model.metadata ?? model.enhancement_metadata;
        return meta?.isDefaultModel && (meta?.defaultModelId || model.defaultModelId);
      });

      if (defaultModels.length === DEFAULT_MODELS.length) {
        return defaultModels;
      }

      return await this.createDefaultModelsForUser(userId);

    } catch (error) {
      console.error('❌ Failed to get default models:', error);
      throw error;
    }
  }

  /**
   * Set a default model as the user's primary avatar
   */
  async setDefaultModelAsPrimary(userId: string, modelId: string): Promise<void> {
    try {
      // First, unset all current primary avatars
      await supabase
        .from('user_avatars')
        .update({ is_primary: false })
        .eq('user_id', userId);

      // Set the selected default model as primary
      const { error } = await supabase
        .from('user_avatars')
        .update({ is_primary: true })
        .eq('id', modelId)
        .eq('user_id', userId);

      if (error) {
        throw new Error(`Failed to set primary avatar: ${error.message}`);
      }

      console.log(`✅ Set default model ${modelId} as primary for user ${userId}`);

    } catch (error) {
      console.error('❌ Failed to set default model as primary:', error);
      throw error;
    }
  }

  /**
   * Get recommended default model for user based on their preferences
   */
  async getRecommendedDefaultModel(userId: string): Promise<DefaultModelAvatar | null> {
    try {
      // Get user profile to check preferences
      const { data: profile } = await supabase
        .from('profiles')
        .select('gender, style_preferences, clothing_sizes, body_measurements')
        .eq('id', userId)
        .single();

      if (!profile) {
        const defaultModels = await this.getDefaultModelsForUser(userId);
        return defaultModels[0] ?? null;
      }

      // Extract preferences
      const bodyMeasurements = profile.body_measurements as any;
      const clothingSizes = profile.clothing_sizes as any;
      
      const userPreferences = {
        bodyType: bodyMeasurements?.bodyType || bodyMeasurements?.build,
        clothingSize: clothingSizes?.top || clothingSizes?.dress,
        height: bodyMeasurements?.height,
        gender: profile.gender || bodyMeasurements?.gender
      };

      // Get recommended model
      const { getRecommendedModel } = await import('../constants/defaultModels');
      const recommendedModelTemplate = getRecommendedModel(userPreferences);

      const availableModels = await this.getDefaultModelsForUser(userId);
      const matchedModel = availableModels.find(model => {
        if (!model) {
          return false;
        }
        if (model.defaultModelId === recommendedModelTemplate.id) {
          return true;
        }
        const meta = model.metadata ?? model.enhancement_metadata;
        return meta?.defaultModelId === recommendedModelTemplate.id;
      });

      if (matchedModel) {
        return matchedModel;
      }

      return availableModels[0] ?? null;

    } catch (error) {
      console.error('❌ Failed to get recommended default model:', error);
      return null;
    }
  }

  /**
   * Get a specific default model by its constant ID (e.g., 'default-george')
   * Creates the model if it doesn't exist for the user
   */
  async getDefaultModelById(userId: string, modelConstantId: string): Promise<DefaultModelAvatar | null> {
    try {
      const existingModels = await this.getDefaultModelsForUser(userId);
      const matchedModel = existingModels.find(model => {
        if (!model) {
          return false;
        }
        if (model.defaultModelId === modelConstantId) {
          return true;
        }
        if (model.id === modelConstantId) {
          return true;
        }
        const meta = model.metadata ?? model.enhancement_metadata;
        return meta?.defaultModelId === modelConstantId;
      });

      if (matchedModel) {
        return matchedModel;
      }

      const modelTemplate = DEFAULT_MODELS.find(m => m.id === modelConstantId);
      if (!modelTemplate) {
        throw new Error(`Default model '${modelConstantId}' not found in constants`);
      }

      console.log(`🎯 Creating default model '${modelConstantId}' for user: ${userId}`);
      const createdModel = await this.createDefaultModelRecord(userId, modelTemplate);
      return createdModel;

    } catch (error) {
      console.error(`❌ Failed to get default model '${modelConstantId}':`, error);
      return null;
    }
  }
}

export const defaultModelService = new DefaultModelService(); 
