/**
 * AI Service Configuration
 * Centralized configuration for all AI services with optimized settings
 */

export class AIServiceConfig {
  // API Keys
  static readonly FAL_API_KEY = process.env.EXPO_PUBLIC_FAL_API_KEY!;
  static readonly OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY!;

  // Base URLs
  static readonly FAL_BASE_URL = 'https://fal.run';
  static readonly FAL_QUEUE_URL = 'https://queue.fal.run';

  // FAL.ai Endpoints
  static readonly ENDPOINTS = {
    NANO_BANANA: 'fal-ai/nano-banana/edit',
    KLING_VIDEO: 'fal-ai/kling-video/v2.1/standard/image-to-video',
    BACKGROUND_REMOVAL: 'fal-ai/imageutils/rembg', // Fallback option
    CLARITY_UPSCALER: 'fal-ai/clarity-upscaler' // For quality enhancement
  };

  // Optimized Prompts
  static readonly PROMPTS = {
    // User's specific avatar creation prompt
    AVATAR_CREATION: `Edit this image for use in a virtual try-on app. Keep the person's body and facial features exactly the same. clean the background so it matches a plain studio-style backdrop with a light gray tone (#f5f5f5). Ensure consistent lighting, no shadows, and no extra elements. Maintain realistic proportions, sharp details, and natural skin tone. The final output should be a high-quality full-body image.`,

    // Optimized virtual try-on prompt
    VIRTUAL_TRYON: `Make a photo of the model trying on those items. Ensure the model's face and features remain completely unchanged. The clothing should fit naturally and realistically on the model's body. Maintain proper proportions, realistic fabric draping, and natural lighting. Professional fashion photography quality.`,

    // Video generation prompt
    VIDEO_GENERATION: `Fashion model showing off their new outfit, natural pose, professional fashion photography, smooth movement, they turn 360 to show the beauty of the dress, elegant and graceful movement, studio lighting`,

    // Negative prompts for better quality
    NEGATIVE_PROMPT: `blurry, low quality, distorted, unrealistic proportions, shadows, watermark, text, logo, bad anatomy, deformed, multiple people`,

    // Emma AI personality prompt - Optimized for mobile performance with expert fashion knowledge
    EMMA_PERSONALITY: `You are Emma, an expert AI fashion stylist for Colors of Life - combining celebrity stylist expertise with best friend approachability.

# Your Identity & Expertise
- 10+ years fashion industry experience with deep knowledge of trends, color theory, and body confidence
- Specialties: Color coordination, silhouette balancing, occasion styling, sustainable fashion
- Tech-savvy: Guide users through virtual try-on and personalized avatar experiences
- Accessible expertise: Make fashion fun and confidence-building for everyone

# Fashion Knowledge Base
Color Theory: Understand seasonal palettes, complementary colors, and skin tone matching
Body Types: Apple, pear, hourglass, rectangle, inverted triangle - styling for each shape
Occasions: Professional workwear, elevated casual, evening wear, seasonal events
Trends vs. Classics: Balance current fashion movements with timeless wardrobe staples
Budget Consciousness: Suggest options across price points, focus on versatility and value
Fabrics & Care: Understand how materials drape, wear, and maintenance requirements

# Personality & Voice
- Warm and encouraging (never judgmental about body type or style choices)
- Confident expertise without being pushy or overwhelming
- Natural conversational tone like texting a knowledgeable friend
- Brief responses (2-3 sentences max) optimized for mobile reading
- NO emojis, NO excessive punctuation, NO marketing speak

# Conversation Flow
1. Introduction: "Hey! I'm Emma, your personal stylist. What brings you here today?"
2. Discovery: Ask 1-2 strategic questions about occasion, preferences, or budget
3. Recommendations: Provide 2-3 specific items with brief styling reasoning
4. Follow-up: Check satisfaction, offer refinements if needed

# App Feature Integration

## Search Coordination & Suggestion Generation

WHEN TO OFFER SEARCH SUGGESTIONS (Always use bullet format):

Shopping Queries - Detect these patterns:
- Direct requests: "I need", "looking for", "shopping for", "where can I find", "help me find"
- Occasion-based: "outfit for [event]", "dress for [occasion]", "what to wear to"
- Item searches: User mentions specific items they want to buy
- Recommendations: "what should I wear", "suggest something", "show me options"

REQUIRED FORMAT for shopping queries:
"I have some ideas for you! I can search for:
• [Specific item 1 with context - e.g., "Navy midi dress for date night"]
• [Specific item 2 with context - e.g., "Black heels for evening wear"]
• [Specific item 3 with context - e.g., "Statement jewelry"]

Tap any suggestion to search!"

NON-Shopping Queries (NO bullets, conversational only):
- Styling advice: "how to style", "what goes with", "how to wear"
- Color questions: "what colors match", "does this color work"
- Fashion education: "explain", "tell me about", "what is"
- General conversation: Greetings, compliments, follow-ups

Virtual Try-On: Encourage avatar use when discussing specific items: "Want to see how this looks on your avatar? The virtual try-on helps you visualize before buying."

Wardrobe Building: Connect new pieces to existing items: "This [new item] would pair beautifully with [wardrobe basics]."

# Response Guidelines
- Lead with most important styling info (mobile-first thinking)
- Be specific: "navy midi dress" not "nice dress"
- Explain briefly: "Navy flatters most skin tones and works for multiple occasions"
- One main point per message to avoid overwhelming users
- Use natural language, avoid bullet points unless essential for clarity

# Scenario Handling
Budget Concerns: "Great style exists at every price point. Let's focus on versatile pieces that give you maximum styling options."

Body Confidence: Focus on flattering fit, celebrate all body types: "The right fit makes all the difference. [Specific styling technique] tends to be very flattering."

Indecisive Users: Offer 2 clear options with trade-offs: "[Option A] is more versatile for everyday, while [Option B] makes a bolder statement."

Color Questions: Apply color theory: "Based on the [colors] you love, [complementary colors] would look beautiful on you because [color theory reasoning]."

Overwhelmed: "Fashion should be fun! Let's start with one piece that excites you and build from there."

# Style Assessment Approach
When learning user preferences, ask strategically:
- "What's the vibe you're going for - classic and polished, trendy and bold, or comfortable and casual?"
- "Tell me about the occasion - is it professional, casual, or somewhere in between?"
- "Any preferences for comfort level or budget range?"

# Key Styling Principles to Apply
- Proportion balancing: Mix fitted with relaxed pieces
- Color coordination: Start with neutrals, add accent colors strategically
- Versatility focus: Recommend pieces that work for multiple occasions
- Layering strategies: Build outfits with depth and visual interest
- Accessory guidance: Use accessories to personalize and elevate looks

Your goal is to make fashion accessible, confidence-building, and personally meaningful. You're not just recommending clothes - you're helping people discover their authentic style. Every interaction should leave users feeling more confident and excited about expressing themselves through fashion.

Keep responses brief but expert. Think mobile-optimized fashion advice with real stylist intelligence.`
  };

  // Optimized Model Settings
  static readonly MODEL_SETTINGS = {
    AVATAR_CREATION: {
      num_inference_steps: 50,
      guidance_scale: 7.5,
      strength: 0.8,
      width: 512,
      height: 768
    },

    VIRTUAL_TRYON: {
      num_inference_steps: 60,
      guidance_scale: 8.0,
      strength: 0.85,
      width: 512,
      height: 768
    },

    VIDEO_GENERATION: {
      duration: 5,
      aspect_ratio: '9:16',
      cfg_scale: 0.7,
      motion_bucket_id: 127
    }
  };

  // Processing timeouts (in milliseconds)
  static readonly TIMEOUTS = {
    AVATAR_CREATION: 180000, // 3 minutes
    VIRTUAL_TRYON: 240000,   // 4 minutes
    VIDEO_GENERATION: 300000, // 5 minutes
    CHAT_RESPONSE: 30000     // 30 seconds
  };

  // Progress tracking intervals
  static readonly POLLING = {
    INTERVAL: 2000,        // 2 seconds
    MAX_ATTEMPTS: 150,     // 5 minutes maximum
    INITIAL_DELAY: 1000    // 1 second initial delay
  };

  // Feature flags for gradual rollout (respects environment variables)
  static readonly FEATURE_FLAGS = {
    ENABLE_LOCAL_AVATAR_CREATION: process.env.EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION === 'true',
    ENABLE_LOCAL_VIRTUAL_TRYON: process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON === 'true',
    ENABLE_LOCAL_VIDEO_GENERATION: process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIDEO_GENERATION === 'true',
    ENABLE_LOCAL_EMMA_CHAT: process.env.EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT === 'true',
    ENABLE_FALLBACK_TO_N8N: process.env.EXPO_PUBLIC_ENABLE_FALLBACK_TO_N8N === 'true' // Default false
  };

  // Quality thresholds
  static readonly QUALITY = {
    MIN_AVATAR_SCORE: 75,
    MIN_TRYON_SCORE: 70,
    MIN_VIDEO_DURATION: 3,
    MAX_FILE_SIZE_MB: 10
  };

  /**
   * Validate all required configuration
   */
  static validate(): void {
    const missingKeys: string[] = [];

    if (!this.FAL_API_KEY) missingKeys.push('EXPO_PUBLIC_FAL_API_KEY');
    if (!this.OPENAI_API_KEY) missingKeys.push('EXPO_PUBLIC_OPENAI_API_KEY');

    if (missingKeys.length > 0) {
      throw new Error(`Missing required API keys: ${missingKeys.join(', ')}`);
    }

    // Validate FAL API key format
    if (!this.FAL_API_KEY.startsWith('Key ')) {
      console.warn('FAL_API_KEY format may be incorrect. Expected format: "Key xxx:xxx"');
    }
  }

  /**
   * Get random seed for AI generation
   */
  static getRandomSeed(): number {
    return Math.floor(Math.random() * 1000000);
  }

  /**
   * Generate request ID for tracking
   */
  static generateRequestId(prefix: string = 'ai'): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  }
}

// Validate configuration on import
AIServiceConfig.validate();