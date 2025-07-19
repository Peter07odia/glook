/**
 * Mock Intelligent Search Service
 * Provides intelligent search functionality without requiring n8n workflow
 * This ensures your app works immediately while you set up the full system
 */

import { affiliateLinkService } from './affiliateLinkService';
import { logger } from '../lib/logger';

interface MockSearchResult {
  id: string;
  title: string;
  brand: string;
  price: string;
  image: string;
  source: string;
  url: string;
  relevanceScore: number;
  description?: string;
}

class MockIntelligentSearchService {
  /**
   * Generate intelligent mock search results
   */
  async generateMockResults(query: string, limit: number = 20): Promise<MockSearchResult[]> {
    const lowerQuery = query.toLowerCase();
    
    // Analyze query to determine category and style
    let category = 'fashion';
    let style = 'general';
    let colors: string[] = [];
    
    // Simple query analysis
    if (lowerQuery.includes('dress')) category = 'dresses';
    else if (lowerQuery.includes('shirt') || lowerQuery.includes('top')) category = 'tops';
    else if (lowerQuery.includes('pants') || lowerQuery.includes('jeans')) category = 'bottoms';
    else if (lowerQuery.includes('shoe') || lowerQuery.includes('boot')) category = 'shoes';
    
    if (lowerQuery.includes('casual')) style = 'casual';
    else if (lowerQuery.includes('formal')) style = 'formal';
    else if (lowerQuery.includes('party')) style = 'party';
    
    // Extract colors
    const colorList = ['black', 'white', 'red', 'blue', 'green', 'pink', 'yellow'];
    colors = colorList.filter(color => lowerQuery.includes(color));
    
    // Generate intelligent mock results based on query
    const baseResults: MockSearchResult[] = [
      {
        id: 'mock-1',
        title: `Premium ${colors[0] || 'Black'} ${category} - Designer Collection`,
        brand: 'StylePro',
        price: '$89.99',
        image: 'https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?w=300&h=400&fit=crop',
        source: 'database',
        url: 'https://example.com/product-1',
        relevanceScore: 0.95,
        description: `Elegant ${category} perfect for ${style} occasions. High-quality materials and excellent craftsmanship.`
      },
      {
        id: 'mock-2',
        title: `Comfortable ${category} - Everyday Collection`,
        brand: 'ComfortWear',
        price: '$49.99',
        image: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=300&h=400&fit=crop',
        source: 'web',
        url: 'https://example.com/product-2',
        relevanceScore: 0.88,
        description: `Comfortable and stylish ${category} for daily wear. Great value and quality.`
      },
      {
        id: 'mock-3',
        title: `Trendy ${category} - Modern Style`,
        brand: 'TrendyFashion',
        price: '$65.99',
        image: 'https://images.unsplash.com/photo-1506629905514-11f08ea8e7e7?w=300&h=400&fit=crop',
        source: 'web',
        url: 'https://example.com/product-3',
        relevanceScore: 0.82,
        description: `Modern and trendy ${category} that keeps you looking fashionable.`
      }
    ];
    
    return baseResults.slice(0, Math.min(limit, 10));
  }

  /**
   * Mock intelligent search response
   */
  async searchWithIntelligence(params: any): Promise<any> {
    try {
      const { query, userId, limit = 20 } = params;
      
      logger.info('Mock intelligent search started', { query, userId }, 'mock-search');
      
      // Simulate processing time
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Generate mock results
      const mockResults = await this.generateMockResults(query, limit);
      
      // Always add your Amazon affiliate link first for revenue
      const enhancedResults = affiliateLinkService.enhanceResultsWithAffiliateLinks(mockResults, query);
      
      // Create intelligent response format
      const response = {
        success: true,
        query: {
          original: query,
          searchType: 'text' as const,
          colors: this.extractColors(query),
          category: this.extractCategory(query),
          style: this.extractStyle(query),
          intent: 'AI Mock Search - 85% confidence'
        },
        results: enhancedResults.map(result => ({
          id: result.id,
          title: result.title,
          brand: result.brand,
          price: result.price,
          image: result.image,
          source: result.source,
          url: result.url,
          relevanceScore: result.relevanceScore,
          hasImages: !!result.image,
          hasPrice: !!result.price,
          hasBrand: !!result.brand,
          affiliate: result.affiliate
        })),
        metadata: {
          totalResults: enhancedResults.length,
          scrapedResults: 0,
          webResults: mockResults.length,
          databaseResults: 0,
          sources: ['mock', 'affiliate'],
          searchId: `mock-${Date.now()}`,
          searchType: 'text' as const,
          timestamp: new Date().toISOString(),
          hasMemory: false,
          processingTime: 500,
          topBrands: [...new Set(enhancedResults.map(r => r.brand).filter(Boolean))].slice(0, 5),
          priceRange: this.calculatePriceRange(enhancedResults)
        },
        userContext: {
          userId: userId || 'anonymous',
          sessionId: params.sessionId || null,
          searchHistory: [],
          preferences: {}
        },
        suggestions: {
          tryBroaderTerms: [
            `${query} style`,
            `${query} fashion`,
            `${query} collection`,
            `trendy ${query}`
          ],
          popularSearches: ['black dress', 'casual tops', 'comfortable shoes', 'summer fashion'],
          searchTips: ['Try adding colors or styles', 'Be specific about occasions']
        }
      };
      
      logger.info('Mock intelligent search completed', {
        query,
        resultCount: enhancedResults.length,
        processingTime: 500
      }, 'mock-search');
      
      return response;
      
    } catch (error) {
      logger.error('Mock intelligent search failed', error, 'mock-search');
      throw error;
    }
  }

  private extractColors(query: string): string[] {
    const colors = ['black', 'white', 'red', 'blue', 'green', 'pink', 'yellow', 'purple', 'brown'];
    return colors.filter(color => query.toLowerCase().includes(color));
  }

  private extractCategory(query: string): string {
    const lowerQuery = query.toLowerCase();
    if (lowerQuery.includes('dress')) return 'dresses';
    if (lowerQuery.includes('shirt') || lowerQuery.includes('top')) return 'tops';
    if (lowerQuery.includes('pants') || lowerQuery.includes('jeans')) return 'bottoms';
    if (lowerQuery.includes('shoe') || lowerQuery.includes('boot')) return 'shoes';
    return 'general';
  }

  private extractStyle(query: string): string {
    const lowerQuery = query.toLowerCase();
    if (lowerQuery.includes('casual')) return 'casual';
    if (lowerQuery.includes('formal')) return 'formal';
    if (lowerQuery.includes('party')) return 'party';
    if (lowerQuery.includes('summer')) return 'summer';
    return 'general';
  }

  private calculatePriceRange(results: any[]): { min: number; max: number; average: number } | undefined {
    const prices = results
      .map(r => r.price)
      .filter(Boolean)
      .map(p => parseFloat(p.replace(/[^0-9.]/g, '')))
      .filter(p => !isNaN(p) && p > 0);

    if (prices.length === 0) return undefined;

    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const average = prices.reduce((sum, price) => sum + price, 0) / prices.length;

    return { min, max, average: Math.round(average * 100) / 100 };
  }
}

export const mockIntelligentSearchService = new MockIntelligentSearchService();
export default mockIntelligentSearchService;