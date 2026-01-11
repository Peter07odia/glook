/**
 * Gemini Virtual Try-On Service
 *
 * Powered by Google Gemini 2.5 Flash with Imagen 3
 * Provides single-API virtual try-on with dynamic variations
 *
 * Features:
 * - Avatar/Model creation from user photos
 * - Virtual try-on with single or multiple garments
 * - Dynamic pose variations
 * - Dynamic scene/background variations
 * - AI-powered color customization
 */

import { GoogleGenAI, GenerateContentResponse, Modality } from "@google/genai";
import { getCurrentUser } from '../lib/supabase';

// =====================================
// Types & Interfaces
// =====================================

export interface GeminiModelCreationRequest {
  userPhotoBase64: string;
  options?: {
    targetPose?: string;
    targetScene?: string;
  };
}

export interface GeminiModelCreationResponse {
  success: boolean;
  message: string;
  modelImageBase64?: string;
  error?: string;
}

export interface GeminiGarment {
  imageBase64?: string;
  imageUrl?: string;
  category: 'top' | 'bottom' | 'dress' | 'outerwear';
  color?: string; // Optional: AI will change color if specified
  name?: string;
}

export interface GeminiTryOnRequest {
  modelImageBase64: string;
  garments: GeminiGarment[];
  options?: {
    preserveBackground?: boolean;
    pose?: string;
    scene?: string;
  };
}

export interface GeminiTryOnResponse {
  success: boolean;
  message: string;
  resultImageBase64?: string;
  error?: string;
}

export interface GeminiVariationRequest {
  baseImageBase64: string;
  targetPose?: string;
  targetScene?: string;
  targetAngle?: string;
}

export interface GeminiVariationResponse {
  success: boolean;
  message: string;
  variationImageBase64?: string;
  error?: string;
}

// =====================================
// Gemini Constants
// =====================================

const GEMINI_MODEL = 'gemini-2.5-flash-image';

export const GEMINI_POSES = [
  "Standing, hands on hips",
  "Walking towards camera",
  "Leaning against a wall",
  "Sitting on a stool",
  "Jumping in the air",
  "Side profile view",
  "Arms crossed",
  "Hand in pocket, casual stance",
  "Looking over shoulder",
  "Dynamic contrapposto pose",
  "Power stance, feet shoulder-width apart",
  "Candid laughing, looking away from camera",
];

export const GEMINI_SCENES = [
  "Neutral Studio",
  "Sunlit Loft Apartment",
  "Chic Boutique Fitting Room",
  "Misty Mountain Morning",
  "Urban Street",
  "Lush Garden",
  "Beach at Sunset",
  "Modern Cafe",
  "Rooftop Overlooking City",
  "Cozy Library",
  "Neon-lit Alleyway",
  "Minimalist Art Gallery",
  "Ancient Ruins",
  "Futuristic Cityscape",
  "Quaint European Village",
  "Snowy Mountain Peak",
  "Rainy Downtown Street at Night",
  "Grand Staircase in a Parisian Building",
  "Sun-drenched Moroccan Riad",
  "Brutalist Concrete Architecture",
];

export const GEMINI_COLORS = [
  '#FFFFFF', // White
  '#000000', // Black
  '#FF3B30', // Red
  '#FF9500', // Orange
  '#FFCC00', // Yellow
  '#34C759', // Green
  '#007AFF', // Blue
  '#5856D6', // Indigo
  '#AF52DE', // Purple
  '#FF2D55', // Pink
];

// =====================================
// Helper Functions
// =====================================

/**
 * Convert URL to base64 string (React Native compatible)
 */
async function urlToBase64(url: string): Promise<string> {
  try {
    const response = await fetch(url);
    const blob = await response.blob();

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        // Extract base64 data without data URL prefix
        const base64Data = base64.split(',')[1];
        resolve(base64Data);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    console.error('URL to base64 conversion failed:', error);
    throw new Error(`Failed to convert URL to base64: ${error}`);
  }
}

/**
 * Parse data URL to extract MIME type and base64 data
 */
function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const arr = dataUrl.split(',');
  if (arr.length < 2) {
    throw new Error("Invalid data URL");
  }

  const mimeMatch = arr[0].match(/:(.*?);/);
  if (!mimeMatch || !mimeMatch[1]) {
    throw new Error("Could not parse MIME type from data URL");
  }

  return { mimeType: mimeMatch[1], data: arr[1] };
}

/**
 * Create Gemini-compatible image part from base64 data
 */
function createImagePart(base64Data: string, mimeType: string = 'image/jpeg') {
  // If base64Data includes data URL prefix, parse it
  if (base64Data.startsWith('data:')) {
    const parsed = parseDataUrl(base64Data);
    return {
      inlineData: {
        mimeType: parsed.mimeType,
        data: parsed.data
      }
    };
  }

  // Otherwise, use as-is with provided MIME type
  return {
    inlineData: {
      mimeType,
      data: base64Data
    }
  };
}

/**
 * Handle Gemini API response and extract image
 */
function handleApiResponse(response: GenerateContentResponse): string {
  // Check for content filtering
  if (response.promptFeedback?.blockReason) {
    const { blockReason, blockReasonMessage } = response.promptFeedback;
    const errorMessage = `Request was blocked. Reason: ${blockReason}. ${blockReasonMessage || ''}`;
    throw new Error(errorMessage);
  }

  // Find the first image part in any candidate
  for (const candidate of response.candidates ?? []) {
    const imagePart = candidate.content?.parts?.find(part => part.inlineData);
    if (imagePart?.inlineData) {
      const { mimeType, data } = imagePart.inlineData;
      return `data:${mimeType};base64,${data}`;
    }
  }

  // Check finish reason if no image found
  const finishReason = response.candidates?.[0]?.finishReason;
  if (finishReason && finishReason !== 'STOP') {
    const errorMessage = `Image generation stopped unexpectedly. Reason: ${finishReason}. This often relates to safety settings.`;
    throw new Error(errorMessage);
  }

  // Provide helpful error message
  const textFeedback = response.text?.trim();
  const errorMessage = `The AI model did not return an image. ` +
    (textFeedback ? `The model responded with text: "${textFeedback}"` :
    "This can happen due to safety filters or if the request is too complex. Please try a different image.");
  throw new Error(errorMessage);
}

// =====================================
// Main Service Class
// =====================================

class GeminiVirtualTryOnService {
  private ai: GoogleGenAI;
  private model: string;

  constructor() {
    const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error('EXPO_PUBLIC_GEMINI_API_KEY is not set in environment variables');
    }

    this.ai = new GoogleGenAI({ apiKey });
    this.model = GEMINI_MODEL;
  }

  /**
   * Generate a fashion model image from user photo
   * Transforms user photo into full-body fashion model suitable for virtual try-on
   */
  async generateModelImage(request: GeminiModelCreationRequest): Promise<GeminiModelCreationResponse> {
    try {
      console.log('🎨 Starting Gemini model image generation');

      const userImagePart = createImagePart(request.userPhotoBase64);

      const prompt = `You are an expert fashion photographer AI. Transform the person in this image into a full-body fashion model photo suitable for an e-commerce website. The background must be a clean, neutral studio backdrop (light gray, #f0f0f0). The person should have a neutral, professional model expression. Preserve the person's identity exactly — the face must remain identical to the input photo, including facial structure, skin tone, hair, and distinguishing features. Also maintain the original body type while placing them in a standard, relaxed standing model pose. The final image must be photorealistic. Return ONLY the final image.`;

      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: { parts: [userImagePart, { text: prompt }] },
        config: {
          responseModalities: [Modality.IMAGE, Modality.TEXT],
        },
      });

      const resultImageBase64 = handleApiResponse(response);

      console.log('✅ Model image generated successfully');

      return {
        success: true,
        message: 'Model image generated successfully',
        modelImageBase64: resultImageBase64
      };
    } catch (error) {
      console.error('❌ Gemini model generation failed:', error);
      return {
        success: false,
        message: 'Failed to generate model image',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Perform virtual try-on with one or more garments
   * Applies clothing items to the model image while preserving identity and background
   */
  async performVirtualTryOn(request: GeminiTryOnRequest): Promise<GeminiTryOnResponse> {
    try {
      console.log('🎯 Starting Gemini virtual try-on');
      console.log(`   Garments: ${request.garments.length}`);

      const modelImagePart = createImagePart(request.modelImageBase64);

      // Prepare garment image parts
      const garmentParts = await Promise.all(
        request.garments.map(async (garment) => {
          if (garment.imageBase64) {
            return createImagePart(garment.imageBase64);
          } else if (garment.imageUrl) {
            const base64 = await urlToBase64(garment.imageUrl);
            return createImagePart(base64);
          } else {
            throw new Error('Garment must have either imageBase64 or imageUrl');
          }
        })
      );

      // Build the prompt
      let prompt = `You are an expert virtual try-on AI. You will be given a 'model image' and one or two 'garment images'. Your task is to create a new photorealistic image where the person from the 'model image' is wearing the provided garments to form a cohesive outfit.

**Crucial Rules:**
1.  **Preserve the Model:** The person's face, hair, body shape, and pose from the 'model image' MUST remain unchanged.
2.  **Preserve the Background:** The entire background from the 'model image' MUST be preserved perfectly.
3.  **Apply Garments:** Realistically fit the new garments onto the person, replacing any existing clothing. The garments should adapt to the pose with natural folds, shadows, and lighting consistent with the scene.
4.  **Output:** Return ONLY the final, edited image. Do not include any text.

**Garment Instructions:**
`;

      request.garments.forEach((garment, index) => {
        prompt += `- Garment ${index + 1} is a **${garment.category}**.`;
        if (garment.color) {
          prompt += ` The style and texture should match the provided image, but the color MUST be changed to **${garment.color}**.`;
        }
        prompt += ` It should be placed on the ${garment.category === 'top' || garment.category === 'outerwear' ? 'upper' : 'lower'} body.\n`;
      });

      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: { parts: [modelImagePart, ...garmentParts, { text: prompt }] },
        config: {
          responseModalities: [Modality.IMAGE, Modality.TEXT],
        },
      });

      const resultImageBase64 = handleApiResponse(response);

      console.log('✅ Virtual try-on completed successfully');

      return {
        success: true,
        message: 'Virtual try-on completed successfully',
        resultImageBase64
      };
    } catch (error) {
      console.error('❌ Gemini virtual try-on failed:', error);
      return {
        success: false,
        message: 'Failed to perform virtual try-on',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Generate a variation of an existing try-on result
   * Changes pose, scene, or angle while preserving the outfit
   */
  async generateVariation(request: GeminiVariationRequest): Promise<GeminiVariationResponse> {
    try {
      console.log('🔄 Starting Gemini variation generation');

      const baseImagePart = createImagePart(request.baseImageBase64);

      let prompt = `You are an expert fashion photographer AI. Take this image and regenerate it.
The person, their identity, and all clothing items MUST remain identical.`;

      if (request.targetScene) {
        prompt += `\nThe new scene should be: "${request.targetScene}".`;
      }

      if (request.targetPose) {
        prompt += `\nThe new pose should be: "${request.targetPose}".`;
      }

      if (request.targetAngle) {
        prompt += `\nThe new camera angle should be: "${request.targetAngle}".`;
      }

      prompt += `\nEnsure the final result is photorealistic and seamless. Return ONLY the final image.`;

      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: { parts: [baseImagePart, { text: prompt }] },
        config: {
          responseModalities: [Modality.IMAGE, Modality.TEXT],
        },
      });

      const variationImageBase64 = handleApiResponse(response);

      console.log('✅ Variation generated successfully');

      return {
        success: true,
        message: 'Variation generated successfully',
        variationImageBase64
      };
    } catch (error) {
      console.error('❌ Gemini variation generation failed:', error);
      return {
        success: false,
        message: 'Failed to generate variation',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
}

// Export singleton instance
export const geminiVirtualTryOnService = new GeminiVirtualTryOnService();
export default geminiVirtualTryOnService;
