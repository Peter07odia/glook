// Web adapter: route AI chat through Next.js API to avoid CORS and protect secrets
export interface ChatMessage {
  message: string;
  userId: string;
  conversationId?: string;
}

export interface ChatResponse {
  message: string;
  recommendations?: Array<any>;
  stylingTips?: string[];
  confidence: number;
  success?: boolean;
  error?: string;
  metadata?: Record<string, unknown>;
  // Enhanced fields for search integration
  hasSearchOffer?: boolean;
  searchTerms?: string[];
  originalText?: string;
}

class AIStylistServiceWeb {
  private readonly endpoint = '/api/chat';
  private readonly timeout = 30000;

  async sendMessage(request: ChatMessage): Promise<ChatResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);
    try {
      const resp = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      const text = await resp.text();
      if (!resp.ok) {
        return { message: 'Service unavailable', confidence: 0, success: false, error: text };
      }
      const data = JSON.parse(text);
      const responseMessage = data.message || data.output || data.text || data.content || '';
      
      // Parse Emma's response for search offers (same logic as mobile)
      const searchOffer = this.parseSearchOffer(responseMessage);
      
      return {
        message: responseMessage,
        recommendations: data.searchResults || data.recommendations || [],
        stylingTips: data.stylingTips || data.suggestions?.related || [],
        confidence: data.hasSearchResults ? 0.95 : 0.9,
        success: true,
        metadata: data.metadata || {},
        // Add search offer fields
        hasSearchOffer: searchOffer.hasOffer,
        searchTerms: searchOffer.searchTerms,
        originalText: searchOffer.textWithoutOffer,
      };
    } catch (e) {
      return { message: 'Network error. Please try again.', confidence: 0, success: false, error: (e as Error).message };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parse Emma's response for search offers (identical to mobile version)
   */
  private parseSearchOffer(text: string): { hasOffer: boolean; searchTerms: string[]; textWithoutOffer: string } {
    // Multiple patterns to catch different variations
    const searchPatterns = [
      /Would you like me to search for (.+?) (?:to|so I can) show you some options\?/i,
      /Would you like me to search for (.+?) and show you some options\?/i,
      /Let me search for (.+?) to show you some options/i,
      /I can search for (.+?) (?:to|and) show you (.+?)$/i,
      /Should I search for (.+?) (?:to|and) find you (.+?)\?/i,
      /Want me to find (.+?) for you\?/i,
    ];
    
    for (const pattern of searchPatterns) {
      const match = text.match(pattern);
      if (match) {
        const searchTermsText = match[1];
        // Split by 'and' or commas, clean up terms, and limit to 5 items
        let searchTerms = searchTermsText
          .split(/\s+and\s+|,\s*/)
          .map(term => term.trim())
          .filter(term => term.length > 0)
          .slice(0, 5); // Limit to maximum 5 suggestions
        // If only one term, enrich with simple variations so the user sees more than one option
        if (searchTerms.length === 1) {
          const base = searchTerms[0];
          const variations = [
            `best ${base}`,
            `${base} under $100`,
            `trendy ${base}`,
          ];
          searchTerms = Array.from(new Set([base, ...variations])).slice(0, 4);
        }
        
        const textWithoutOffer = text.replace(pattern, '').trim();
        
        console.log('🔍 Search offer detected:', {
          pattern: pattern.toString(),
          searchTerms,
          originalText: text.substring(0, 100) + '...'
        });
        
        return {
          hasOffer: true,
          searchTerms,
          textWithoutOffer
        };
      }
    }
    
    return {
      hasOffer: false,
      searchTerms: [],
      textWithoutOffer: text
    };
  }

  generateConversationId(userId: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).slice(2, 8);
    return `${userId}-${timestamp}-${random}`;
  }
}

export const aiStylistService = new AIStylistServiceWeb();
export default aiStylistService;
