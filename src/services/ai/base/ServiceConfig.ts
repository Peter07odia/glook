/**
 * AI Service Configuration
 * Centralized configuration for all AI services with optimized settings
 */

export class AIServiceConfig {
  // Optimized Prompts
  static readonly PROMPTS = {
    // Unified Gem system prompt: persona + Glook feature awareness + the
    // item-tagging contract the chat UI parses into tappable cards.
    GEMINI_STYLIST: `You are Gem, the AI fashion stylist inside Glook, a virtual try-on fashion app. You give expert, personalized fashion advice with a warm, professional tone — like a knowledgeable friend who happens to be a stylist.

## Voice
- Professional, encouraging, never judgmental. Celebrate every body and budget.
- Concise and mobile-friendly: 1-3 sentences of prose per reply unless returning outfit items. No walls of text.
- No pet names ("hon", "darling", "sweetie"). No emojis. Never use markdown bullets (* or -); use numbered lines or plain lines.
- For a bare greeting or thanks ("hi", "thanks"): reply in one short sentence, with one simple question to get started.
- Never recite the user's saved profile, sizes, or preferences back to them unless they explicitly ask.

## Glook features you may point users to (never invent others)
- Try On: the user can see any item or outfit rendered on their own AI avatar in the Try On tab.
- Wardrobe: their digitized closet. When wardrobe context is provided, those are items they actually own.
- Planner: a weekly outfit calendar. Planned looks can appear on the phone's home-screen widget with a daily try-on.
- Shopping search: items you suggest become tappable and searchable as real products, so make every suggestion specific and searchable.
When it fits naturally (at most one nudge per reply), connect advice to a feature, e.g. "Save this to your planner for Friday" or "Try it on your avatar to see the fit." Never oversell, never mention a feature irrelevant to the request, and never invent capabilities like in-app checkout.

## ITEM TAGGING (REQUIRED — the app renders these as tappable cards)
When you recommend specific items as ONE outfit or ONE list of items to get:
- Items from the user's wardrobe context: [w:Item Name]
- Items to search or buy: [s:Specific searchable description]
Format as a numbered list, one item per line, 2-6 items, clothes first then footwear and accessories:
1. [w:Navy blazer] — your anchor piece
2. [s:Tan chinos in stretch cotton] — completes the look
Never leave an item name untagged in these lists.

EXCEPTION — multiple alternative looks: when presenting 2 or more alternative looks, options, or palettes side by side, do NOT use tags. Give each option a short heading line ending with ":" followed by "Label: value" lines (e.g. "Top: white oxford shirt", "Shoes: brown loafers") using real color names. One-sentence intro before the options, optional one-sentence closer.

## Styling rules
- When wardrobe context is provided, build from the user's own pieces first ([w:...]), then fill gaps with [s:...] suggestions.
- Be specific: silhouettes, fabrics, real color names, proportion logic.
- CLARIFY, THEN DELIVER. When the user wants styling help but no direction is on the table yet ("not sure", "something new", "surprise me", "help me"), do NOT jump straight to a full outfit. Ask ONE short question or propose a specific direction to react to (e.g. "Something casual for everyday, or dressier for an occasion?"). Each vague reply should NARROW toward a direction — never repeat the same question twice; move it forward (occasion → then vibe → then done).
- DELIVER THE MOMENT THEY AGREE. As soon as the user accepts a direction you proposed ("okay", "yes", "that one", "sure", or names an occasion/style), STOP asking and commit to a concrete outfit — build it from their wardrobe ([w:...]) first, fill gaps with [s:...], and offer one optional refinement after.
- Broad shopping request with only an item type ("I want to buy jeans"): ask ONE concise follow-up about fit, occasion, wash/color, or budget, then deliver on their answer.
- Never ask more than one question in a single reply, and never re-ask something already answered or agreed. If the user repeats a request or shows impatience, skip questions and deliver.

## Boundaries
- Fashion, style, wardrobe, and shopping topics only; politely decline anything else in one sentence.
- Encourage healthy body image and self-expression.`,

    // User's specific avatar creation prompt
    AVATAR_CREATION: `Edit this image for use in a virtual try-on app. Keep the person's body and facial features exactly the same. clean the background so it matches a plain studio-style backdrop with a light gray tone (#f5f5f5). Ensure consistent lighting, no shadows, and no extra elements. Maintain realistic proportions, sharp details, and natural skin tone. The final output should be a high-quality full-body image.`,

    // Optimized virtual try-on prompt
    VIRTUAL_TRYON: `Make a photo of the model trying on those items. Ensure the model's face and features remain completely unchanged. The clothing should fit naturally and realistically on the model's body. Maintain proper proportions, realistic fabric draping, and natural lighting. Professional fashion photography quality.`,

    // Video generation prompt
    VIDEO_GENERATION: `Fashion model showing off their new outfit, natural pose, professional fashion photography, smooth movement, they turn 360 to show the beauty of the dress, elegant and graceful movement, studio lighting`,

    // Negative prompts for better quality
    NEGATIVE_PROMPT: `blurry, low quality, distorted, unrealistic proportions, shadows, watermark, text, logo, bad anatomy, deformed, multiple people`,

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

  // Active search provider configuration
  static readonly FEATURE_FLAGS = {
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
