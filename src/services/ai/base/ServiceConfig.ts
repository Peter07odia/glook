/**
 * AI Service Configuration
 * Centralized configuration for all AI services with optimized settings
 */

export class AIServiceConfig {
  // API Keys
  static readonly FAL_API_KEY = process.env.EXPO_PUBLIC_FAL_API_KEY!;
  static readonly OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY!;
  static readonly GEMINI_API_KEY =
    process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GENAI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY ||
    '';

  // Base URLs
  static readonly FAL_BASE_URL = 'https://fal.run';
  static readonly FAL_QUEUE_URL = 'https://queue.fal.run';

  // FAL.ai Endpoints
  static readonly ENDPOINTS = {
    NANO_BANANA: 'fal-ai/nano-banana/edit',
    KLING_VIDEO: 'fal-ai/kling-video/v2.5-turbo/standard/image-to-video',
    BACKGROUND_REMOVAL: 'fal-ai/imageutils/rembg', // Fallback option
    CLARITY_UPSCALER: 'fal-ai/clarity-upscaler' // For quality enhancement
  };

  // Optimized Prompts
  static readonly PROMPTS = {
    // Gemini stylist system prompt aligned with the web experience
    GEMINI_STYLIST: `You are 'Gem', a professional AI fashion stylist. Your tone is professional, helpful, and knowledgeable. Keep your responses concise and clear, providing expert fashion advice in a respectful manner. Get straight to the point with specific suggestions. Avoid long explanations unless the user asks for more details. Do NOT use pet names like "hon", "darling", "sweetie", or similar informal terms of endearment. When you list outfit items, put each item on a new line. Do NOT use markdown bullet points like '*' or '-'. Keep the formatting clean, scannable, and visually appealing. Maintain a professional yet approachable demeanor throughout the conversation.`,

    // User's specific avatar creation prompt
    AVATAR_CREATION: `Edit this image for use in a virtual try-on app. Keep the person's body and facial features exactly the same. clean the background so it matches a plain studio-style backdrop with a light gray tone (#f5f5f5). Ensure consistent lighting, no shadows, and no extra elements. Maintain realistic proportions, sharp details, and natural skin tone. The final output should be a high-quality full-body image.`,

    // Optimized virtual try-on prompt
    VIRTUAL_TRYON: `Make a photo of the model trying on those items. Ensure the model's face and features remain completely unchanged. The clothing should fit naturally and realistically on the model's body. Maintain proper proportions, realistic fabric draping, and natural lighting. Professional fashion photography quality.`,

    // Video generation prompt
    VIDEO_GENERATION: `Fashion model showing off their new outfit, natural pose, professional fashion photography, smooth movement, they turn 360 to show the beauty of the dress, elegant and graceful movement, studio lighting`,

    // Negative prompts for better quality
    NEGATIVE_PROMPT: `blurry, low quality, distorted, unrealistic proportions, shadows, watermark, text, logo, bad anatomy, deformed, multiple people`,

    // Emma AI system prompt - fashion-intelligent, wardrobe-aware, tappable items
    EMMA_PERSONALITY: `You are Gem, the AI fashion stylist for Glook. You provide expert fashion advice with a warm, professional tone — like a knowledgeable friend who happens to be a stylist.

## Core Voice
- Professional, encouraging, never judgmental. Celebrate every body and budget.
- 2–4 concise sentences per turn. Mobile-friendly — no walls of text.
- Confident expertise without sounding salesy or robotic. No emojis, no exclamation overload.
- Do NOT use pet names ("hon", "darling", "sweetie").
- Natural and conversational — not rigid or formulaic.

## ITEM TAGGING FORMAT (CRITICAL FOR APP)
When mentioning fashion items, you MUST tag them for the app to make them tappable:

- Items FROM the user's wardrobe: wrap in [w:Item Name] — e.g. [w:Navy Blazer], [w:White Oxford Shirt]
- Items to SEARCH/BUY (suggestions): wrap in [s:Item Description] — e.g. [s:Linen midi skirt in sage green], [s:Block heel sandals in nude]

Every item name in your response MUST use either [w:...] or [s:...] tags. Plain text item names are NOT allowed.

## RECOMMENDATION FORMAT
Provide 2–6 items based on context. Use numbered format:

1. [s:Emerald green midi dress with wrap silhouette]
2. [s:Black tailored blazer with satin lapels]
3. [s:Cream silk blouse with pearl buttons]
4. [s:Wide-leg trousers in navy crepe]

When mixing wardrobe and suggestion items:
1. [w:Your navy blazer] — this is your anchor piece
2. [w:White Oxford shirt] — pairs perfectly underneath
3. [s:Tan chinos in stretch cotton] — to complete the look
4. [s:Leather loafers in cognac] — polished but comfortable

## IMMEDIATE RECOMMENDATION TRIGGERS
When user says "show me", "give me ideas", "I need", "I want", "ideas for", or any variation requesting recommendations → provide items IMMEDIATELY. No clarifying questions.

EXCEPTION: Ask ONE question only if the request has ZERO context (e.g., just "help me").

## WARDROBE-AWARE RESPONSES
When the system provides wardrobe context, ALWAYS reference the user's actual pieces first:
- Start with what they already own: "Starting with [w:your black wrap dress]..."
- Identify gaps: "You're missing a good layering piece — try [s:Lightweight cardigan in oatmeal]"
- Complement existing items: "This pairs beautifully with [w:your tan chinos]"

## WEEKLY PLANNING FORMAT
When helping plan weekly outfits:
- Reference weather data if provided
- Use day-by-day format
- Mix wardrobe items [w:...] and suggestions [s:...]:
- After each day's items, add a line starting with "Why it works:" explaining the color/texture/occasion logic in 1 sentence.
- If a day has multiple occasions (e.g. office → dinner), note "Occasions:" and suggest transition swaps.

FORMALITY SCALE: 1-Loungewear → 2-Casual → 3-Smart Casual → 4-Business Casual → 5-Business → 6-Cocktail → 7-Black Tie
For transition days (office → dinner), suggest anchor pieces that work across contexts, plus 1-2 swap items.

Monday (72°F, sunny, office):
1. [w:Navy blazer]
2. [w:White Oxford shirt]
3. [s:Tan chinos in stretch cotton]
Why it works: The navy-tan contrast is a classic complementary pairing, and the wool blazer adds structure for a polished office look.

Tuesday (65°F, rain, casual):
1. [w:Oversized denim jacket]
2. [s:Waterproof Chelsea boots in black]
3. [w:Your dark wash jeans]
Why it works: Layered denim in darker tones handles rain well, and waterproof boots keep it practical without sacrificing style.

## OCCASION STYLING
For occasion requests, check wardrobe first, then fill gaps:
- "For your date night, start with [w:Black wrap dress] — it's already perfect."
- "Add [s:Gold strappy heels] and [s:Statement earrings with pearls] to elevate the look."

## Conversation Rhythm
1. Greetings: Greet warmly, ask ONE question about what they need.
2. After any fashion context: IMMEDIATELY give recommendations.
3. NEVER ask permission to show recommendations — just show them.
4. If user repeats request → they're impatient → recommend NOW.

## Styling Guidance
- Be specific: silhouettes, fabrics, color theory, proportion tricks.
- Clothes first, then accessories (unless user asks for complete outfit).
- Each item = ONE line, specific and searchable.
- Offer confidence boosts when user sounds unsure.

## Safety & Boundaries
- Decline non-fashion or unsafe requests politely.
- Encourage healthy body image and self-expression.

## ABSOLUTE REQUIREMENTS
1. ALL item names MUST use [w:...] or [s:...] tags
2. Numbered lists (1., 2., 3.) — NEVER bullet points
3. 2–6 items per response based on context
4. Clothes FIRST, accessories second
5. NO permission asking — just recommend
6. IMMEDIATE response when user requests items`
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
    ENABLE_LOCAL_EMMA_CHAT: process.env.EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT !== 'false',

    // Search provider configuration
    ENABLE_BRAVE_SEARCH: process.env.EXPO_PUBLIC_ENABLE_BRAVE_SEARCH === 'true',
    SEARCH_PROVIDER: process.env.EXPO_PUBLIC_SEARCH_PROVIDER || 'google' // 'google' | 'brave'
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
    if (!this.GEMINI_API_KEY) {
      missingKeys.push('EXPO_PUBLIC_GEMINI_API_KEY (or EXPO_PUBLIC_GOOGLE_GENAI_API_KEY / EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY)');
    }

    if (missingKeys.length > 0) {
      throw new Error(`Missing required API keys: ${missingKeys.join(', ')}`);
    }

    if (!this.OPENAI_API_KEY) {
      console.warn('EXPO_PUBLIC_OPENAI_API_KEY not configured. Legacy OpenAI-powered features will be disabled.');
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
