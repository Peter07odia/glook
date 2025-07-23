import { logger } from '../lib/logger';
import { FashionSearchResult } from './basicFashionSearch';

interface SearchCoordination {
  shouldSearch: boolean;
  searchQueries: string[];
  adviceMapping: Record<string, string>;
  searchMetadata: {
    emmaResponse: string;
    extractionConfidence: number;
    coordinationType: 'specific_recommendations' | 'general_advice' | 'conversational' | 'interactive_offer';
    timestamp: string;
  };
}

interface OpenAIResponse {
  shouldSearch: boolean;
  searchQueries: string[];
  adviceMapping: Record<string, string>;
  coordinationType: string;
  confidence: number;
}

class SearchCoordinatorService {
  private readonly OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY;
  private readonly OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

  constructor() {
    if (!this.OPENAI_API_KEY) {
      console.warn('⚠️ OpenAI API key not found - Search coordination will use fallback logic');
    }
  }

  /**
   * Main coordination method - analyzes Emma's response and determines search strategy
   */
  async coordinateSearch(emmaResponse: string): Promise<SearchCoordination> {
    const startTime = Date.now();
    
    try {
      console.log('🧠 OpenAI coordinating search for Emma\'s response...');
      
      // If no API key, use fallback logic
      if (!this.OPENAI_API_KEY) {
        return this.fallbackCoordination(emmaResponse);
      }

      const coordination = await this.openAICoordination(emmaResponse);
      const processingTime = Date.now() - startTime;
      
      console.log(`✨ Search coordination completed in ${processingTime}ms:`, {
        shouldSearch: coordination.shouldSearch,
        queriesCount: coordination.searchQueries.length,
        adviceItems: Object.keys(coordination.adviceMapping).length,
        type: coordination.searchMetadata.coordinationType
      });

      return {
        ...coordination,
        searchMetadata: {
          emmaResponse: emmaResponse.substring(0, 200), // Truncate for storage
          extractionConfidence: coordination.searchMetadata.extractionConfidence,
          coordinationType: coordination.searchMetadata.coordinationType,
          timestamp: new Date().toISOString(),
        }
      };

    } catch (error) {
      logger.error('Search coordination failed, using fallback', error, 'search-coordinator');
      return this.fallbackCoordination(emmaResponse);
    }
  }

  /**
   * OpenAI-powered search coordination
   */
  private async openAICoordination(emmaResponse: string): Promise<SearchCoordination> {
    const prompt = this.buildCoordinationPrompt(emmaResponse);
    
    const response = await fetch(this.OPENAI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are a fashion search coordinator. Analyze stylist responses and extract actionable product searches with specific advice.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.3,
        max_tokens: 500,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`OpenAI API error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content;
    
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    // Parse OpenAI response
    let openaiResult: OpenAIResponse;
    try {
      openaiResult = JSON.parse(content);
    } catch (parseError) {
      console.warn('⚠️ Failed to parse OpenAI response, using fallback');
      return this.fallbackCoordination(emmaResponse);
    }

    // Validate and structure response
    return {
      shouldSearch: openaiResult.shouldSearch || false,
      searchQueries: (openaiResult.searchQueries || []).slice(0, 2), // Limit to 2 queries
      adviceMapping: openaiResult.adviceMapping || {},
      searchMetadata: {
        emmaResponse,
        extractionConfidence: Math.min(openaiResult.confidence || 0.5, 1.0),
        coordinationType: this.validateCoordinationType(openaiResult.coordinationType),
        timestamp: new Date().toISOString(),
      }
    };
  }

  /**
   * Build the prompt for OpenAI coordination
   */
  private buildCoordinationPrompt(emmaResponse: string): string {
    return `Analyze this fashion stylist (Emma) response and determine if we should search for products.

Emma's Response: "${emmaResponse}"

RULES:
1. ONLY search if Emma explicitly asks "Would you like me to find/show some..." OR "Should I search for..." OR user directly requests "show me" products
2. Do NOT search for general advice that mentions items (like "consider packing swimwear")
3. Do NOT search unless Emma is offering to show specific products to the user
4. Maximum 2 different search queries
5. Each search query should be 2-4 words, focused and specific
6. CRITICAL: If Emma is just giving general advice or answering questions, DO NOT SEARCH

Return ONLY valid JSON in this exact format:
{
  "shouldSearch": boolean,
  "searchQueries": ["query1", "query2"],
  "adviceMapping": {
    "product_type1": "Emma's specific advice for this product",
    "product_type2": "Emma's specific advice for this product"
  },
  "coordinationType": "specific_recommendations" | "general_advice" | "conversational" | "interactive_offer",
  "confidence": 0.0-1.0
}

Examples:

Emma: "For tonight, I'd suggest a chic black dress with statement jewelry. Would you like me to show you some options?"
Response: {
  "shouldSearch": true,
  "searchQueries": ["black evening dress", "statement jewelry"],
  "adviceMapping": {
    "dress": "chic black for tonight",
    "jewelry": "statement pieces"
  },
  "coordinationType": "interactive_offer",
  "confidence": 0.9
}

Emma: "Is that too simple? Do you want me to show some cool styles? If yes show, if no continue chatting"
Response: {
  "shouldSearch": true,
  "searchQueries": ["stylish dress", "cool fashion"],
  "adviceMapping": {
    "dress": "cool and stylish options",
    "style": "trendy and fashionable"
  },
  "coordinationType": "interactive_offer",
  "confidence": 0.8
}

Emma: "For Cancun, you'll want swimwear, cover-ups, lightweight dresses, and shorts for beach days."
Response: {
  "shouldSearch": false,
  "searchQueries": [],
  "adviceMapping": {},
  "coordinationType": "general_advice",
  "confidence": 0.8
}

Emma: "What occasion are you dressing for? That would help me give better advice"
Response: {
  "shouldSearch": false,
  "searchQueries": [],
  "adviceMapping": {},
  "coordinationType": "conversational",
  "confidence": 0.8
}`;
  }

  /**
   * Fallback coordination when OpenAI is not available
   */
  private fallbackCoordination(emmaResponse: string): SearchCoordination {
    const lowerResponse = emmaResponse.toLowerCase();
    
    // Check if Emma is offering to show products (interactive offer)
    const interactiveOfferPatterns = [
      'do you want me to show', 'would you like to see', 'want me to find',
      'shall i show', 'should i show', 'if yes show', 'show some'
    ];

    const isInteractiveOffer = interactiveOfferPatterns.some(pattern => 
      lowerResponse.includes(pattern)
    );

    if (isInteractiveOffer) {
      // Emma is offering to show products - trigger search
      return {
        shouldSearch: true,
        searchQueries: ['fashion dress', 'stylish outfit'],
        adviceMapping: {
          'dress': 'Emma recommended styles',
          'outfit': 'cool and trendy options'
        },
        searchMetadata: {
          emmaResponse: emmaResponse.substring(0, 200),
          extractionConfidence: 0.8,
          coordinationType: 'interactive_offer',
          timestamp: new Date().toISOString(),
        }
      };
    }

    // Check if Emma is asking questions (conversational)
    const conversationalPatterns = [
      'what occasion', 'tell me more', 'what style', 'what color', 'where are you',
      'what are you looking for', 'can you share', 'would you like', '?'
    ];

    // Exclude interactive offers from conversational check
    const isConversational = conversationalPatterns.some(pattern => 
      lowerResponse.includes(pattern)
    ) && !isInteractiveOffer;

    if (isConversational) {
      return {
        shouldSearch: false,
        searchQueries: [],
        adviceMapping: {},
        searchMetadata: {
          emmaResponse: emmaResponse.substring(0, 200),
          extractionConfidence: 0.7,
          coordinationType: 'conversational',
          timestamp: new Date().toISOString(),
        }
      };
    }

    // Look for specific product mentions
    const productKeywords = [
      'dress', 'shirt', 'blouse', 'jeans', 'pants', 'skirt', 'jacket', 'coat',
      'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'bag', 'jewelry'
    ];

    const mentionedProducts: string[] = [];
    const searchQueries: string[] = [];
    const adviceMapping: Record<string, string> = {};

    productKeywords.forEach(product => {
      if (lowerResponse.includes(product)) {
        mentionedProducts.push(product);
        
        // Create search query with context
        let searchQuery = product;
        
        // Add color context
        const colors = ['black', 'white', 'red', 'blue', 'navy', 'pink'];
        const mentionedColor = colors.find(color => lowerResponse.includes(color));
        if (mentionedColor) {
          searchQuery = `${mentionedColor} ${product}`;
        }

        // Add occasion context
        if (lowerResponse.includes('evening') || lowerResponse.includes('night')) {
          searchQuery += ' evening';
        } else if (lowerResponse.includes('casual')) {
          searchQuery += ' casual';
        } else if (lowerResponse.includes('formal')) {
          searchQuery += ' formal';
        }

        searchQueries.push(searchQuery);
        
        // Extract simple advice
        if (lowerResponse.includes('perfect for')) {
          const perfectMatch = emmaResponse.match(new RegExp(`${product}[^.]*perfect for[^.]*`, 'i'));
          if (perfectMatch) {
            adviceMapping[product] = perfectMatch[0].replace(product, '').trim();
          }
        } else if (lowerResponse.includes('recommend')) {
          adviceMapping[product] = `Recommended by Emma`;
        } else {
          adviceMapping[product] = `Great choice for your style`;
        }
      }
    });

    return {
      shouldSearch: searchQueries.length > 0,
      searchQueries: searchQueries.slice(0, 2), // Limit to 2
      adviceMapping,
      searchMetadata: {
        emmaResponse: emmaResponse.substring(0, 200),
        extractionConfidence: 0.6,
        coordinationType: mentionedProducts.length > 0 ? 'specific_recommendations' : 'general_advice',
        timestamp: new Date().toISOString(),
      }
    };
  }

  /**
   * Validate coordination type from OpenAI response
   */
  private validateCoordinationType(type: string): 'specific_recommendations' | 'general_advice' | 'conversational' | 'interactive_offer' {
    const validTypes = ['specific_recommendations', 'general_advice', 'conversational', 'interactive_offer'];
    return validTypes.includes(type) ? type as any : 'general_advice';
  }

  /**
   * Map Emma's advice to products using semantic matching
   */
  mapAdviceToProducts(
    products: FashionSearchResult[], 
    adviceMapping: Record<string, string>
  ): FashionSearchResult[] {
    return products.map(product => {
      // Find the best matching advice for this product
      let bestAdvice = '';
      let bestScore = 0;

      Object.entries(adviceMapping).forEach(([productType, advice]) => {
        const score = this.calculateProductMatchScore(product, productType);
        if (score > bestScore) {
          bestScore = score;
          bestAdvice = advice;
        }
      });

      // Only apply advice if we have a decent match (> 0.3)
      if (bestScore > 0.3 && bestAdvice) {
        return {
          ...product,
          aiAdvice: bestAdvice
        };
      }

      return product;
    });
  }

  /**
   * Calculate how well a product matches a product type from advice mapping
   */
  private calculateProductMatchScore(product: FashionSearchResult, productType: string): number {
    const productText = `${product.title} ${product.brand || ''} ${product.description || ''}`.toLowerCase();
    const type = productType.toLowerCase();

    // Direct match
    if (productText.includes(type)) {
      return 1.0;
    }

    // Semantic matches
    const semanticMatches: Record<string, string[]> = {
      'dress': ['gown', 'frock', 'sundress', 'maxi', 'midi', 'mini'],
      'shoes': ['footwear', 'boots', 'sneakers', 'heels', 'sandals', 'flats'],
      'bag': ['purse', 'handbag', 'tote', 'clutch', 'backpack', 'satchel'],
      'jewelry': ['necklace', 'earrings', 'bracelet', 'ring', 'watch', 'accessory'],
      'top': ['shirt', 'blouse', 't-shirt', 'tank', 'camisole'],
      'bottom': ['pants', 'jeans', 'shorts', 'skirt', 'leggings']
    };

    const synonyms = semanticMatches[type] || [];
    const matchingScore = synonyms.reduce((score, synonym) => {
      return productText.includes(synonym) ? Math.max(score, 0.7) : score;
    }, 0);

    return matchingScore;
  }

  /**
   * Get coordination analytics
   */
  async getCoordinationStats(): Promise<{
    openaiAvailable: boolean;
    averageProcessingTime: number;
    coordinationTypes: Record<string, number>;
  }> {
    return {
      openaiAvailable: !!this.OPENAI_API_KEY,
      averageProcessingTime: 0, // Would track this in production
      coordinationTypes: {
        specific_recommendations: 0,
        general_advice: 0,
        conversational: 0
      }
    };
  }
}

export const searchCoordinatorService = new SearchCoordinatorService();
export type { SearchCoordination };