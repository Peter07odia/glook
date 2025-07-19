/**
 * Affiliate Link Service
 * Handles affiliate link generation and tracking
 */

interface AffiliateConfig {
  amazon: {
    baseUrl: string;
    tag: string;
  };
}

class AffiliateLinkService {
  private config: AffiliateConfig;

  constructor() {
    // Extract the tag from your affiliate link: https://amzn.to/46dwJe1
    this.config = {
      amazon: {
        baseUrl: 'https://amzn.to',
        tag: '46dwJe1', // Your actual affiliate tag from the link
      }
    };
  }

  /**
   * Generate Amazon affiliate link for a product
   */
  generateAmazonLink(productId?: string, searchQuery?: string): string {
    // If we have a specific product ID, we could create a direct link
    // For now, we'll use your general affiliate link for the fashion niche
    return `https://amzn.to/${this.config.amazon.tag}`;
  }

  /**
   * Generate affiliate link based on search query and product type
   */
  generateSmartAffiliateLink(query: string, category?: string): string {
    // For now, return your main affiliate link
    // Later this could be enhanced to generate specific product links
    return this.generateAmazonLink();
  }

  /**
   * Track affiliate link clicks (for analytics)
   */
  trackAffiliateClick(link: string, query: string, userId?: string): void {
    try {
      // Log the click for analytics
      console.log('🔗 Affiliate link clicked:', {
        link,
        query,
        userId,
        timestamp: new Date().toISOString()
      });

      // You could enhance this to send analytics to your backend
      // or track conversion rates
    } catch (error) {
      console.error('Error tracking affiliate click:', error);
    }
  }

  /**
   * Create a fashion product result with affiliate link
   */
  createAffiliateProduct(searchQuery: string, category?: string): any {
    const affiliateLink = this.generateSmartAffiliateLink(searchQuery, category);
    
    return {
      id: `affiliate-${Date.now()}`,
      title: `${category || 'Fashion'} Collection - Amazon`,
      description: `Discover amazing ${category || 'fashion'} items on Amazon. Quality products at great prices.`,
      brand: 'Amazon',
      price: 'See Amazon',
      image: 'https://m.media-amazon.com/images/G/01/amazonmobile/images/Amazon_logo_RGB._CB650107568_.jpg',
      source: 'affiliate',
      url: affiliateLink,
      relevanceScore: 0.8,
      affiliate: {
        network: 'amazon',
        commissionRate: 4.0, // Amazon's typical commission rate for fashion
        trackingUrl: affiliateLink
      },
      hasAffiliateLink: true,
      isSponsored: true
    };
  }

  /**
   * Enhance existing search results with affiliate opportunities
   */
  enhanceResultsWithAffiliateLinks(results: any[], searchQuery: string): any[] {
    // Add your Amazon affiliate link as the first result for revenue
    const affiliateProduct = this.createAffiliateProduct(searchQuery);
    
    // Return affiliate product first, then other results
    return [affiliateProduct, ...results];
  }
}

export const affiliateLinkService = new AffiliateLinkService();
export default affiliateLinkService;