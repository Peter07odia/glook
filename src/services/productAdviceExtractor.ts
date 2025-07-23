import { FashionSearchResult } from './basicFashionSearch';
import { logger } from '../lib/logger';

interface ProductAdviceMatch {
  productKeywords: string[];
  advice: string;
  confidence: number;
}

class ProductAdviceExtractor {
  
  /**
   * Extract product-specific advice from Emma's AI response
   * Links advice sentences to specific products based on keywords and context
   */
  extractProductAdvice(
    aiResponse: string, 
    products: FashionSearchResult[]
  ): FashionSearchResult[] {
    if (!aiResponse || !products.length) return products;

    try {
      console.log('🔍 Extracting product advice from Emma\'s response...');
      
      // Split Emma's response into sentences for analysis
      const sentences = this.splitIntoSentences(aiResponse);
      
      // Extract advice patterns for each product
      const productAdviceMatches = this.matchAdviceToProducts(sentences, products);
      
      // Apply the extracted advice to products
      const enrichedProducts = products.map(product => {
        const matchedAdvice = productAdviceMatches.find(match => 
          this.isProductMatch(product, match.productKeywords)
        );
        
        if (matchedAdvice && matchedAdvice.confidence > 0.6) {
          return {
            ...product,
            aiAdvice: matchedAdvice.advice
          };
        }
        
        return product;
      });

      const adviceCount = enrichedProducts.filter(p => p.aiAdvice).length;
      console.log(`✨ Added advice to ${adviceCount}/${products.length} products`);
      
      return enrichedProducts;
      
    } catch (error) {
      logger.error('Failed to extract product advice', error, 'product-advice');
      return products;
    }
  }

  /**
   * Split text into meaningful sentences
   */
  private splitIntoSentences(text: string): string[] {
    return text
      .split(/[.!?]+/)
      .map(sentence => sentence.trim())
      .filter(sentence => sentence.length > 10) // Filter out very short fragments
      .map(sentence => sentence.replace(/^\W+|\W+$/g, '')); // Clean leading/trailing punctuation
  }

  /**
   * Match advice sentences to specific products
   */
  private matchAdviceToProducts(sentences: string[], products: FashionSearchResult[]): ProductAdviceMatch[] {
    const matches: ProductAdviceMatch[] = [];
    
    for (const sentence of sentences) {
      const lowerSentence = sentence.toLowerCase();
      
      // Skip generic sentences that don't contain product advice
      if (this.isGenericSentence(lowerSentence)) continue;
      
      // Extract product keywords mentioned in this sentence
      const productKeywords = this.extractProductKeywords(lowerSentence);
      
      // Check if sentence contains fashion advice indicators
      const hasAdviceIndicators = this.hasAdviceIndicators(lowerSentence);
      
      if (productKeywords.length > 0 && hasAdviceIndicators) {
        const confidence = this.calculateConfidence(lowerSentence, productKeywords);
        
        matches.push({
          productKeywords,
          advice: this.cleanAdviceText(sentence),
          confidence
        });
      }
    }
    
    return matches;
  }

  /**
   * Extract fashion product keywords from a sentence
   */
  private extractProductKeywords(sentence: string): string[] {
    const fashionKeywords = [
      // Clothing types
      'dress', 'dresses', 'shirt', 'shirts', 'blouse', 'blouses', 
      'top', 'tops', 'jeans', 'pants', 'trousers', 'skirt', 'skirts',
      'jacket', 'jackets', 'coat', 'coats', 'sweater', 'sweaters',
      'cardigan', 'cardigans', 'hoodie', 'hoodies', 'blazer', 'blazers',
      'shorts', 'leggings', 'tights',
      
      // Footwear
      'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'flats',
      'loafers', 'pumps', 'stilettos',
      
      // Accessories
      'bag', 'bags', 'purse', 'purses', 'handbag', 'handbags',
      'jewelry', 'necklace', 'necklaces', 'bracelet', 'bracelets',
      'earrings', 'ring', 'rings', 'watch', 'watches',
      
      // Descriptive terms
      'black', 'white', 'red', 'blue', 'green', 'yellow', 'pink',
      'navy', 'beige', 'brown', 'gray', 'grey', 'purple', 'orange',
      'casual', 'formal', 'elegant', 'chic', 'trendy', 'classic',
      'vintage', 'modern', 'bohemian', 'minimalist'
    ];
    
    const foundKeywords: string[] = [];
    
    for (const keyword of fashionKeywords) {
      if (sentence.includes(keyword)) {
        foundKeywords.push(keyword);
      }
    }
    
    return [...new Set(foundKeywords)]; // Remove duplicates
  }

  /**
   * Check if sentence contains advice indicators
   */
  private hasAdviceIndicators(sentence: string): boolean {
    const advicePatterns = [
      // Direct recommendations
      'recommend', 'suggest', 'would suggest', 'i recommend', 'i suggest',
      'perfect for', 'ideal for', 'great for', 'excellent for',
      'would work well', 'would look great', 'would be perfect',
      
      // Style advice
      'complements', 'pairs well', 'goes well with', 'matches',
      'flattering', 'suits your', 'enhances', 'accentuates',
      
      // Occasion advice
      'for a', 'perfect for a', 'ideal for a', 'great for a',
      'wear to', 'suitable for', 'appropriate for',
      
      // Styling tips
      'style it with', 'pair it with', 'wear it with',
      'accessorize with', 'combine with',
      
      // Quality/fit advice
      'fits well', 'good quality', 'comfortable', 'versatile',
      'timeless', 'investment piece', 'staple piece'
    ];
    
    return advicePatterns.some(pattern => sentence.includes(pattern));
  }

  /**
   * Check if a sentence is too generic to be useful product advice
   */
  private isGenericSentence(sentence: string): boolean {
    const genericPatterns = [
      'hello', 'hi there', 'how can i help', 'what can i do',
      'i\'m here to help', 'let me know', 'feel free to ask',
      'happy to help', 'anything else', 'hope this helps'
    ];
    
    return genericPatterns.some(pattern => sentence.includes(pattern));
  }

  /**
   * Calculate confidence score for advice matching
   */
  private calculateConfidence(sentence: string, productKeywords: string[]): number {
    let confidence = 0.5; // Base confidence
    
    // More product keywords = higher confidence
    confidence += Math.min(productKeywords.length * 0.1, 0.3);
    
    // Specific advice patterns increase confidence
    const strongAdvicePatterns = [
      'perfect for', 'ideal for', 'recommend', 'suggest',
      'complements your', 'flattering on', 'suits you'
    ];
    
    if (strongAdvicePatterns.some(pattern => sentence.includes(pattern))) {
      confidence += 0.2;
    }
    
    // Length-based confidence (too short or too long reduces confidence)
    if (sentence.length >= 20 && sentence.length <= 150) {
      confidence += 0.1;
    }
    
    return Math.min(confidence, 1.0);
  }

  /**
   * Check if product matches the extracted keywords
   */
  private isProductMatch(product: FashionSearchResult, keywords: string[]): boolean {
    const productText = `${product.title} ${product.brand || ''} ${product.description || ''}`.toLowerCase();
    
    // Check if any keyword appears in the product information
    const directMatches = keywords.filter(keyword => productText.includes(keyword));
    
    // Require at least one direct match or strong semantic similarity
    return directMatches.length > 0;
  }

  /**
   * Clean and format advice text for display
   */
  private cleanAdviceText(advice: string): string {
    return advice
      .trim()
      .replace(/^(This |That |The |A |An )/i, '') // Remove common prefixes
      .replace(/\s+/g, ' ') // Normalize whitespace
      .substring(0, 120) // Limit length for card display
      .trim();
  }

  /**
   * Extract styling tips from Emma's response
   */
  extractStylingTips(aiResponse: string): string[] {
    try {
      const sentences = this.splitIntoSentences(aiResponse);
      
      const stylingTips = sentences
        .filter(sentence => {
          const lower = sentence.toLowerCase();
          return (
            lower.includes('style it') ||
            lower.includes('pair it') ||
            lower.includes('wear it with') ||
            lower.includes('accessorize') ||
            lower.includes('combine with') ||
            lower.includes('goes well with')
          );
        })
        .map(tip => this.cleanAdviceText(tip))
        .slice(0, 3); // Limit to 3 tips
      
      return stylingTips;
    } catch (error) {
      logger.error('Failed to extract styling tips', error, 'product-advice');
      return [];
    }
  }
}

export const productAdviceExtractor = new ProductAdviceExtractor();
export { ProductAdviceExtractor };