// Fashion Suggestions Service
// Manages dynamic fashion suggestions with context awareness
// Integrates with local Emma AI and search services

export interface FashionSuggestion {
  id: string;
  text: string;
  category: 'occasion' | 'style' | 'item' | 'color' | 'season';
  priority: number;
  searchTerm: string; // The actual term to search for
  context?: string; // Why this suggestion was generated
}

export interface SuggestionContext {
  userQuery: string;
  conversationHistory: string[];
  detectedKeywords: string[];
  suggestedCategory: string;
  confidenceScore: number;
}

export interface FashionSuggestionsResponse {
  suggestions: FashionSuggestion[];
  context: SuggestionContext;
  fallbackToStatic: boolean;
}

class FashionSuggestionsService {
  private readonly maxSuggestions = 5;
  private readonly confidenceThreshold = 0.6;

  /**
   * Generate fashion suggestions ONLY when Emma provides explicit recommendations
   * No proactive generation - suggestions must be structured (bullets/lists)
   */
  async generateSuggestions(
    userQuery: string,
    emmaResponse: string,
    conversationHistory: string[] = []
  ): Promise<FashionSuggestionsResponse> {
    try {
      console.log('Analyzing Emma response for explicit recommendations');

      // Early exit 1: Check if user query is conversational
      if (this.isConversationalQuery(userQuery)) {
        console.log('User query is conversational, no suggestions needed');
        return this.emptyResponse(userQuery, conversationHistory, 'conversation');
      }

      // Early exit 2: Check if Emma's response is conversational (no product focus)
      if (this.isEmmaResponseConversational(emmaResponse)) {
        console.log('Emma response is conversational, no suggestions needed');
        return this.emptyResponse(userQuery, conversationHistory, 'conversation');
      }

      // Early exit 3: Check if Emma is asking permission (suggestions should wait)
      if (this.isAskingPermission(emmaResponse)) {
        console.log('Emma is asking permission, waiting for user confirmation');
        return this.emptyResponse(userQuery, conversationHistory, 'awaiting_permission');
      }

      // Only proceed if Emma provides explicit structured recommendations
      const suggestions = this.parseEmmaSuggestions(emmaResponse);

      if (suggestions.length === 0) {
        console.log('No explicit structured recommendations found in Emma response');
        return this.emptyResponse(userQuery, conversationHistory, 'no_recommendations');
      }

      // Return the explicit recommendations
      const result: FashionSuggestionsResponse = {
        suggestions: suggestions.slice(0, this.maxSuggestions),
        context: {
          userQuery,
          conversationHistory,
          detectedKeywords: this.extractFashionKeywords(emmaResponse.toLowerCase()),
          suggestedCategory: 'item',
          confidenceScore: 1.0 // High confidence for explicit recommendations
        },
        fallbackToStatic: false
      };

      console.log(`Generated ${result.suggestions.length} explicit Emma recommendations`);
      return result;

    } catch (error) {
      console.error('Failed to generate fashion suggestions:', error);
      return this.emptyResponse(userQuery, conversationHistory, 'error');
    }
  }

  /**
   * Helper to create empty response
   */
  private emptyResponse(
    userQuery: string,
    conversationHistory: string[],
    reason: string
  ): FashionSuggestionsResponse {
    return {
      suggestions: [],
      context: {
        userQuery,
        conversationHistory,
        detectedKeywords: [],
        suggestedCategory: reason,
        confidenceScore: 0
      },
      fallbackToStatic: false
    };
  }

  /**
   * Check if Emma's response is conversational (not product-focused)
   */
  private isEmmaResponseConversational(emmaResponse: string): boolean {
    // Short responses are likely conversational
    if (emmaResponse.length < 50) {
      return true;
    }

    const lowerResponse = emmaResponse.toLowerCase();

    // Check for conversational patterns
    const conversationalPatterns = [
      /^(hi|hello|hey|welcome)/i,
      /how can I (?:help|assist)/i,
      /nice to (?:meet|chat)/i,
      /you're welcome/i,
      /thank you/i,
      /sounds? (?:good|great|perfect)/i,
      /that's (?:great|wonderful|perfect)/i,
      /i understand/i,
      /got it/i,
      /what (?:kind|type|style) of/i, // Questions about preferences
      /tell me more about/i,
      /what's the occasion/i,
      /any specific/i,
    ];

    // If Emma is asking questions, it's conversational
    const questionCount = (emmaResponse.match(/\?/g) || []).length;
    if (questionCount >= 2) {
      return true;
    }

    // Check if response matches conversational patterns
    if (conversationalPatterns.some(pattern => pattern.test(lowerResponse))) {
      return true;
    }

    // Check if response has NO fashion product mentions (likely just chat)
    const hasFashionMentions = this.looksLikeProductRecommendation(emmaResponse);
    if (!hasFashionMentions) {
      return true;
    }

    return false;
  }

  /**
   * Parse Emma's response for EXPLICIT bullet-point or numbered list suggestions ONLY
   * No natural language parsing fallback - suggestions must be structured
   */
  parseEmmaSuggestions(emmaResponse: string): FashionSuggestion[] {
    console.log('Parsing Emma response for explicit structured suggestions');

    const suggestions: FashionSuggestion[] = [];

    // Look for bullet points or numbered lists in Emma's response
    const bulletPatterns = [
      /^[•\-\*]\s*(.+)$/gm,
      /^\d+\.\s*(.+)$/gm,
    ];

    for (const pattern of bulletPatterns) {
      const matches = emmaResponse.match(pattern);
      if (matches && matches.length > 0) {
        matches.forEach((match, index) => {
          const text = match.replace(/^[•\-\*\d\.\s]+/, '').trim();
          // Only include if it's substantial and looks like a product recommendation
          if (text && text.length > 5 && this.looksLikeProductRecommendation(text)) {
            suggestions.push({
              id: `emma_${Date.now()}_${index}`,
              text,
              category: this.detectCategory(text),
              priority: index + 1,
              searchTerm: this.optimizeSearchTerm(text),
              context: 'Explicit Emma recommendation'
            });
          }
        });
        break; // Use first matching pattern
      }
    }

    console.log(`Found ${suggestions.length} explicit structured suggestions from Emma`);
    return suggestions;
  }

  /**
   * Check if text looks like a product recommendation (contains fashion items)
   */
  private looksLikeProductRecommendation(text: string): boolean {
    const lowerText = text.toLowerCase();
    const fashionTerms = [
      'dress', 'top', 'blouse', 'shirt', 'pants', 'jeans', 'skirt',
      'shoes', 'heels', 'boots', 'sneakers', 'sandals',
      'jacket', 'coat', 'sweater', 'cardigan',
      'bag', 'purse', 'clutch', 'tote',
      'accessories', 'jewelry', 'necklace', 'earrings', 'bracelet',
      'belt', 'scarf', 'hat', 'sunglasses'
    ];

    return fashionTerms.some(term => lowerText.includes(term));
  }

  /**
   * Check if Emma is asking permission to show suggestions
   * Patterns like "Would you like to see...", "Shall I show you...", etc.
   */
  isAskingPermission(emmaResponse: string): boolean {
    const lowerResponse = emmaResponse.toLowerCase();
    const permissionPatterns = [
      /would you like (?:to see|me to show)/i,
      /shall I show you/i,
      /want (?:to see|me to show)/i,
      /interested in seeing/i,
      /can I (?:show|suggest)/i,
      /let me (?:show|suggest)/i,
      /ready to (?:see|explore)/i,
    ];

    return permissionPatterns.some(pattern => pattern.test(lowerResponse));
  }



  /**
   * Extract fashion-related keywords from text
   */
  private extractFashionKeywords(text: string): string[] {
    const fashionKeywords = {
      occasions: ['date', 'work', 'party', 'wedding', 'casual', 'formal', 'interview', 'vacation', 'beach', 'dinner'],
      items: ['dress', 'shirt', 'blouse', 'top', 'pants', 'jeans', 'skirt', 'shoes', 'heels', 'boots', 'sneakers', 'bag', 'jacket', 'coat', 'sweater', 'accessories'],
      styles: ['boho', 'classic', 'trendy', 'vintage', 'modern', 'chic', 'elegant', 'casual', 'formal', 'streetwear'],
      colors: ['black', 'white', 'blue', 'red', 'green', 'navy', 'pink', 'brown', 'gray', 'yellow', 'purple'],
      seasons: ['summer', 'winter', 'spring', 'fall', 'autumn'],
      sizes: ['petite', 'plus', 'tall', 'regular'],
      materials: ['cotton', 'silk', 'wool', 'denim', 'leather', 'lace']
    };

    const found: string[] = [];
    Object.values(fashionKeywords).flat().forEach(keyword => {
      if (text.includes(keyword)) {
        found.push(keyword);
      }
    });

    return [...new Set(found)]; // Remove duplicates
  }


  /**
   * Detect if query is conversational (not shopping-related)
   */
  private isConversationalQuery(query: string): boolean {
    const lowerQuery = query.toLowerCase().trim();

    // Gratitude/acknowledgment phrases
    const gratitudePatterns = [
      /^thanks?\b/i,
      /^thank you\b/i,
      /^ty\b/i,
      /^thx\b/i,
      /^appreciate/i,
      /^grateful/i,
    ];

    // Greetings
    const greetingPatterns = [
      /^hi\b/i,
      /^hello\b/i,
      /^hey\b/i,
      /^good (morning|afternoon|evening)/i,
      /^how are you/i,
    ];

    // Farewells
    const farewellPatterns = [
      /^bye\b/i,
      /^goodbye\b/i,
      /^see you/i,
      /^talk to you later/i,
      /^ttyl\b/i,
      /^later\b/i,
    ];

    // General conversation
    const conversationalPatterns = [
      /^(okay|ok|cool|nice|great|awesome|perfect)\b/i,
      /^that('s| is) (good|great|perfect|helpful)/i,
      /^i (see|understand|got it)/i,
      /^makes sense/i,
      /^sounds (good|great|perfect)/i,
    ];

    const allPatterns = [
      ...gratitudePatterns,
      ...greetingPatterns,
      ...farewellPatterns,
      ...conversationalPatterns
    ];

    return allPatterns.some(pattern => pattern.test(lowerQuery));
  }


  /**
   * Detect category from suggestion text
   */
  private detectCategory(text: string): FashionSuggestion['category'] {
    const lowerText = text.toLowerCase();

    if (lowerText.includes('dress') || lowerText.includes('shirt') || lowerText.includes('pants')) {
      return 'item';
    }
    if (lowerText.includes('black') || lowerText.includes('white') || lowerText.includes('red')) {
      return 'color';
    }
    if (lowerText.includes('boho') || lowerText.includes('classic') || lowerText.includes('trendy')) {
      return 'style';
    }
    if (lowerText.includes('summer') || lowerText.includes('winter')) {
      return 'season';
    }
    if (lowerText.includes('party') || lowerText.includes('work') || lowerText.includes('date')) {
      return 'occasion';
    }

    return 'item'; // Default
  }

  /**
   * Optimize search term for better results
   */
  private optimizeSearchTerm(text: string): string {
    // Remove common words that don't help search
    let optimized = text
      .replace(/\b(the|a|an|and|or|but|in|on|at|to|for|of|with|by)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Add "buy" for better product results
    if (!optimized.toLowerCase().includes('buy') && !optimized.toLowerCase().includes('shop')) {
      optimized = `${optimized} buy`;
    }

    return optimized;
  }

}


export const fashionSuggestionsService = new FashionSuggestionsService();
export default fashionSuggestionsService;