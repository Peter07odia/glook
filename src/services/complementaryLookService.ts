// Complementary Look Service
// Generates intelligent fashion suggestions based on vision analysis
// Coordinates with search services to find complementary items

import { logger } from '../lib/logger';
import { visionAnalysisService } from './visionAnalysisService';
import { fashionSearchService } from './fashionSearchService';
import { googleCustomSearchService } from './search';
import {
  VisionAnalysisResult,
  ComplementarySuggestion,
  FashionCategory,
  FashionStyle,
} from '../types/vision';

/**
 * Complementary look request configuration
 */
export interface ComplementaryLookRequest {
  /** Current item analysis */
  currentItem: VisionAnalysisResult;
  /** User's style preferences (optional) */
  userPreferences?: {
    styles?: FashionStyle[];
    priceRange?: { min?: number; max?: number };
    favoriteColors?: string[];
  };
  /** Maximum number of suggestions */
  maxSuggestions?: number;
  /** Whether to execute searches immediately */
  executeSearches?: boolean;
}

/**
 * Enhanced complementary suggestion with search results
 */
export interface EnhancedComplementarySuggestion extends ComplementarySuggestion {
  /** Search results (if executeSearches is true) */
  searchResults?: Array<{
    id: string;
    title: string;
    brand?: string;
    price?: string;
    image?: string;
    url?: string;
    source?: string;
  }>;
  /** Whether search was executed */
  searchExecuted: boolean;
}

/**
 * Complete complementary look response
 */
export interface ComplementaryLookResponse {
  success: boolean;
  suggestions: EnhancedComplementarySuggestion[];
  originalItem: VisionAnalysisResult;
  stylingAdvice?: string;
  error?: {
    message: string;
    details?: any;
  };
}

class ComplementaryLookService {
  private readonly MAX_SEARCH_RESULTS_PER_CATEGORY = 8;
  private readonly DEFAULT_MAX_SUGGESTIONS = 4;

  /**
   * Generate complementary look suggestions for a fashion item
   */
  async getSuggestions(request: ComplementaryLookRequest): Promise<ComplementaryLookResponse> {
    const startTime = Date.now();

    try {
      logger.info('Generating complementary look suggestions', {
        category: request.currentItem.category,
        executeSearches: request.executeSearches,
      }, 'complementary');

      // Get AI-generated complementary suggestions
      const suggestions = await this.generateComplementarySuggestions(request);

      // Execute searches if requested
      let enhancedSuggestions: EnhancedComplementarySuggestion[];
      if (request.executeSearches) {
        enhancedSuggestions = await this.executeSearchesForSuggestions(suggestions);
      } else {
        enhancedSuggestions = suggestions.map(s => ({
          ...s,
          searchExecuted: false,
        }));
      }

      // Generate overall styling advice
      const stylingAdvice = this.generateStylingAdvice(request.currentItem, enhancedSuggestions);

      const processingTime = Date.now() - startTime;
      logger.info('Complementary look suggestions complete', {
        suggestionCount: enhancedSuggestions.length,
        processingTime,
      }, 'complementary');

      return {
        success: true,
        suggestions: enhancedSuggestions,
        originalItem: request.currentItem,
        stylingAdvice,
      };

    } catch (error: any) {
      logger.error('Failed to generate complementary suggestions', error, 'complementary');
      return {
        success: false,
        suggestions: [],
        originalItem: request.currentItem,
        error: {
          message: error.message || 'Failed to generate suggestions',
          details: error,
        },
      };
    }
  }

  /**
   * Generate complementary suggestions using vision AI
   */
  private async generateComplementarySuggestions(
    request: ComplementaryLookRequest
  ): Promise<ComplementarySuggestion[]> {
    const { currentItem, userPreferences, maxSuggestions } = request;

    // Determine what categories complement the current item
    const complementaryCategories = this.getComplementaryCategories(currentItem.category);

    // If we have an image URL, use vision service for AI-generated suggestions
    // Otherwise, use rule-based suggestions
    let aiSuggestions: ComplementarySuggestion[] = [];

    // Rule-based fallback suggestions
    const ruleBased = this.generateRuleBasedSuggestions(
      currentItem,
      complementaryCategories,
      userPreferences
    );

    // Combine and prioritize suggestions
    const combined = [...aiSuggestions, ...ruleBased];

    // Sort by priority and limit
    const sorted = combined
      .sort((a, b) => b.priority - a.priority)
      .slice(0, maxSuggestions || this.DEFAULT_MAX_SUGGESTIONS);

    return sorted;
  }

  /**
   * Determine which categories complement a given category
   */
  private getComplementaryCategories(category: FashionCategory): FashionCategory[] {
    const complementMap: Record<FashionCategory, FashionCategory[]> = {
      'tops': ['bottoms', 'shoes', 'accessories', 'outerwear'],
      'bottoms': ['tops', 'shoes', 'accessories', 'outerwear'],
      'dress': ['shoes', 'accessories', 'outerwear'],
      'shoes': ['tops', 'bottoms', 'accessories'],
      'accessories': ['tops', 'bottoms', 'shoes', 'outerwear'],
      'outerwear': ['tops', 'bottoms', 'shoes'],
      'activewear': ['shoes', 'accessories'],
      'swimwear': ['accessories', 'outerwear'],
      'loungewear': ['accessories'],
      'undergarments': [],
      'unknown': ['tops', 'bottoms', 'shoes', 'accessories'],
    };

    return complementMap[category] || [];
  }

  /**
   * Generate rule-based complementary suggestions
   */
  private generateRuleBasedSuggestions(
    item: VisionAnalysisResult,
    complementaryCategories: FashionCategory[],
    userPreferences?: ComplementaryLookRequest['userPreferences']
  ): ComplementarySuggestion[] {
    const suggestions: ComplementarySuggestion[] = [];

    // Color harmony rules
    const harmoniousColors = this.getHarmoniousColors(item.colors.primary);

    // Generate suggestions for each complementary category
    for (const category of complementaryCategories) {
      const suggestion = this.createCategorySuggestion(
        category,
        item,
        harmoniousColors,
        userPreferences
      );
      if (suggestion) {
        suggestions.push(suggestion);
      }
    }

    return suggestions;
  }

  /**
   * Create suggestion for a specific category
   */
  private createCategorySuggestion(
    category: FashionCategory,
    currentItem: VisionAnalysisResult,
    harmoniousColors: string[],
    userPreferences?: ComplementaryLookRequest['userPreferences']
  ): ComplementarySuggestion | null {
    // Determine priority based on category importance
    const priority = this.getCategoryPriority(category, currentItem.category);

    // Build search query
    const searchQuery = this.buildSearchQuery(category, currentItem, harmoniousColors, userPreferences);

    // Color recommendations
    const recommendedColors = this.getRecommendedColors(harmoniousColors, currentItem.colors.primary);

    // Styling tips
    const stylingTips = this.getStylingTips(category, currentItem);

    // Reasoning
    const reasoning = this.generateReasoning(category, currentItem);

    return {
      category,
      searchQuery,
      recommendedColors,
      reasoning,
      stylingTips,
      priority,
      suggestedAttributes: {
        materials: this.getSuggestedMaterials(category, currentItem),
        patterns: this.getSuggestedPatterns(category, currentItem),
        styles: this.getSuggestedStyles(currentItem.styles),
      },
    };
  }

  /**
   * Get harmonious colors based on color theory
   */
  private getHarmoniousColors(primaryColor: string): string[] {
    // Simplified color harmony - in production, use a proper color theory library
    const colorHarmony: Record<string, string[]> = {
      // Neutrals
      'black': ['white', 'gray', 'beige', 'cream', 'navy'],
      'white': ['black', 'navy', 'gray', 'pastel', 'any color'],
      'gray': ['white', 'black', 'navy', 'burgundy', 'mustard'],
      'beige': ['white', 'brown', 'navy', 'olive', 'rust'],
      'cream': ['brown', 'tan', 'gold', 'rust', 'forest green'],

      // Blues
      'navy': ['white', 'cream', 'tan', 'burgundy', 'gray'],
      'blue': ['white', 'cream', 'brown', 'yellow', 'orange'],
      'light blue': ['white', 'navy', 'tan', 'peach', 'coral'],

      // Reds/Pinks
      'red': ['black', 'white', 'navy', 'denim', 'gray'],
      'burgundy': ['cream', 'camel', 'gray', 'black', 'forest green'],
      'pink': ['white', 'gray', 'navy', 'beige', 'olive'],

      // Greens
      'green': ['beige', 'tan', 'white', 'denim', 'rust'],
      'olive': ['cream', 'rust', 'burgundy', 'camel', 'white'],
      'forest green': ['cream', 'brown', 'burgundy', 'tan', 'gold'],

      // Yellows/Oranges
      'yellow': ['navy', 'gray', 'white', 'denim', 'brown'],
      'mustard': ['navy', 'burgundy', 'forest green', 'brown', 'cream'],
      'orange': ['navy', 'denim', 'white', 'olive', 'brown'],

      // Browns
      'brown': ['cream', 'beige', 'forest green', 'burgundy', 'rust'],
      'tan': ['white', 'navy', 'burgundy', 'forest green', 'rust'],
      'camel': ['white', 'navy', 'burgundy', 'gray', 'black'],
    };

    const normalized = primaryColor.toLowerCase();
    return colorHarmony[normalized] || ['neutral', 'white', 'black'];
  }

  /**
   * Build optimized search query
   */
  private buildSearchQuery(
    category: FashionCategory,
    currentItem: VisionAnalysisResult,
    harmoniousColors: string[],
    userPreferences?: ComplementaryLookRequest['userPreferences']
  ): string {
    const parts: string[] = [];

    // Add style if present
    if (currentItem.styles && currentItem.styles.length > 0) {
      parts.push(currentItem.styles[0]);
    }

    // Add color suggestion
    if (harmoniousColors.length > 0) {
      parts.push(harmoniousColors[0]);
    }

    // Add category
    parts.push(category);

    // Add gender if known
    if (currentItem.genderTarget && currentItem.genderTarget !== 'unknown') {
      parts.push(currentItem.genderTarget);
    }

    return parts.join(' ');
  }

  /**
   * Get recommended colors
   */
  private getRecommendedColors(harmoniousColors: string[], primaryColor: string): string[] {
    // Take top 3 harmonious colors
    return harmoniousColors.slice(0, 3);
  }

  /**
   * Generate styling tips
   */
  private getStylingTips(category: FashionCategory, currentItem: VisionAnalysisResult): string[] {
    const tips: string[] = [];

    const categoryTips: Record<FashionCategory, string[]> = {
      'tops': [
        'Tuck in for a more polished look',
        'Layer with outerwear for dimension',
        'Balance proportions with fitted bottoms',
      ],
      'bottoms': [
        'Match formality level with your top',
        'Consider hemline with shoe choice',
        'Balance volume - fitted top with wide pants or vice versa',
      ],
      'shoes': [
        'Match metal hardware to jewelry',
        'Consider occasion and comfort',
        'Coordinate with bag color',
      ],
      'accessories': [
        'Keep it simple - one statement piece',
        'Match metals across all accessories',
        'Scale jewelry to your proportions',
      ],
      'outerwear': [
        'Ensure it fits shoulders perfectly',
        'Layer length - longer over shorter',
        'Match formality to occasion',
      ],
      'dress': [],
      'activewear': ['Prioritize comfort and breathability', 'Mix patterns with solids'],
      'swimwear': ['Choose coverage level for activity', 'Coordinate with accessories'],
      'loungewear': ['Choose soft, comfortable fabrics', 'Layer for warmth'],
      'undergarments': [],
      'unknown': [],
    };

    return categoryTips[category] || ['Style according to your personal taste', 'Consider the occasion'];
  }

  /**
   * Generate reasoning for suggestion
   */
  private generateReasoning(category: FashionCategory, currentItem: VisionAnalysisResult): string {
    const reasons: Record<FashionCategory, string> = {
      'tops': `Completes the outfit by adding the necessary upper body piece that works with your ${currentItem.category}`,
      'bottoms': `Balances the look and provides a foundation for your ${currentItem.category}`,
      'shoes': `Grounds the outfit and ties the color palette together`,
      'accessories': `Adds personality and pulls the entire look together`,
      'outerwear': `Provides layering and elevates the overall style`,
      'dress': `Offers a complete look option`,
      'activewear': `Complements your athletic style`,
      'swimwear': `Coordinates with your beachwear`,
      'loungewear': `Adds comfort and style`,
      'undergarments': `Provides essential foundation`,
      'unknown': `Works well with your current piece`,
    };

    return reasons[category] || `Complements your ${currentItem.category} perfectly`;
  }

  /**
   * Get category priority
   */
  private getCategoryPriority(category: FashionCategory, currentCategory: FashionCategory): number {
    // Higher priority for essential complementary pieces
    if (currentCategory === 'tops' && category === 'bottoms') return 5;
    if (currentCategory === 'bottoms' && category === 'tops') return 5;
    if (currentCategory === 'dress' && category === 'shoes') return 5;
    if (category === 'shoes') return 4;
    if (category === 'outerwear') return 3;
    if (category === 'accessories') return 2;
    return 1;
  }

  /**
   * Get suggested materials
   */
  private getSuggestedMaterials(category: FashionCategory, currentItem: VisionAnalysisResult): string[] {
    // Match or complement material weight and formality
    if (!currentItem.materials || currentItem.materials.length === 0) {
      return [];
    }

    const firstMaterial = currentItem.materials[0].toLowerCase();

    if (firstMaterial.includes('silk') || firstMaterial.includes('satin')) {
      return ['silk', 'cotton', 'linen'];
    }
    if (firstMaterial.includes('denim')) {
      return ['cotton', 'linen', 'jersey'];
    }
    if (firstMaterial.includes('leather')) {
      return ['cotton', 'silk', 'denim'];
    }

    return ['cotton', 'linen', 'jersey'];
  }

  /**
   * Get suggested patterns
   */
  private getSuggestedPatterns(category: FashionCategory, currentItem: VisionAnalysisResult): string[] {
    if (!currentItem.patterns || currentItem.patterns.length === 0) {
      return ['solid', 'subtle pattern'];
    }

    const hasPattern = currentItem.patterns.some(p => p !== 'solid');

    // If current item has pattern, suggest solid
    if (hasPattern) {
      return ['solid'];
    }

    // If current item is solid, can add pattern
    return ['solid', 'striped', 'subtle print'];
  }

  /**
   * Get suggested styles
   */
  private getSuggestedStyles(currentStyles: FashionStyle[]): FashionStyle[] {
    if (!currentStyles || currentStyles.length === 0) {
      return ['casual'];
    }

    // Return compatible styles
    return currentStyles.slice(0, 2);
  }

  /**
   * Execute searches for all suggestions
   */
  private async executeSearchesForSuggestions(
    suggestions: ComplementarySuggestion[]
  ): Promise<EnhancedComplementarySuggestion[]> {
    logger.info('Executing searches for suggestions', { count: suggestions.length }, 'complementary');

    const enhanced = await Promise.all(
      suggestions.map(async (suggestion) => {
        try {
          // Execute search using Google Custom Search
          const searchResults = await googleCustomSearchService.search(
            suggestion.searchQuery,
            1, // startIndex
            this.MAX_SEARCH_RESULTS_PER_CATEGORY // limit
          );

          return {
            ...suggestion,
            searchResults: searchResults.results?.map(r => ({
              id: r.id,
              title: r.title,
              brand: r.brand,
              price: r.price,
              image: r.image,
              url: r.url,
              source: r.siteName || 'web', // Use siteName as source
            })) || [],
            searchExecuted: true,
          };
        } catch (error) {
          logger.error(`Failed to execute search for ${suggestion.category}`, error, 'complementary');
          return {
            ...suggestion,
            searchResults: [],
            searchExecuted: false,
          };
        }
      })
    );

    return enhanced;
  }

  /**
   * Generate overall styling advice
   */
  private generateStylingAdvice(
    item: VisionAnalysisResult,
    suggestions: EnhancedComplementarySuggestion[]
  ): string {
    const style = item.styles?.[0] || 'casual';
    const color = item.colors.primary;

    return `For your ${color} ${item.category}, I recommend creating a ${style} look. ${suggestions.length > 0 ? `Start with ${suggestions[0].reasoning.toLowerCase()}` : 'Mix and match these pieces for various occasions.'}`;
  }
}

// Export singleton instance
export const complementaryLookService = new ComplementaryLookService();
export default complementaryLookService;
