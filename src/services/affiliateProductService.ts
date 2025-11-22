import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';

interface AffiliateProduct {
  externalId: string;
  affiliateNetwork: 'cj' | 'amazon' | 'shareasale' | 'impact';
  advertiserName?: string;
  name: string;
  description?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  price?: number;
  originalPrice?: number;
  currency?: string;
  discountPercentage?: number;
  imageUrl?: string;
  additionalImages?: string[];
  affiliateUrl: string;
  commissionRate?: number;
  commissionType?: 'percentage' | 'fixed';
  colors?: string[];
  sizes?: string[];
  materials?: string[];
  styleTags?: string[];
  fashionRelevanceScore?: number;
  qualityScore?: number;
  popularityScore?: number;
}

interface ProductIngestionResult {
  success: boolean;
  processed: number;
  inserted: number;
  updated: number;
  errors: string[];
}

class AffiliateProductService {
  private readonly openAIApiKey: string;

  constructor() {
    this.openAIApiKey = process.env.EXPO_PUBLIC_OPENAI_API_KEY || '';
  }

  /**
   * Ingest products from various affiliate networks
   */
  async ingestProducts(products: AffiliateProduct[]): Promise<ProductIngestionResult> {
    const result: ProductIngestionResult = {
      success: true,
      processed: 0,
      inserted: 0,
      updated: 0,
      errors: []
    };

    logger.info('Starting product ingestion', { count: products.length }, 'affiliate-ingestion');

    for (const product of products) {
      try {
        result.processed++;

        // Enhance product with AI analysis
        const enhancedProduct = await this.enhanceProductWithAI(product);

        // Insert or update product in database
        const upsertResult = await this.upsertProduct(enhancedProduct);
        
        if (upsertResult.isNewProduct) {
          result.inserted++;
        } else {
          result.updated++;
        }

        // Log progress every 10 products
        if (result.processed % 10 === 0) {
          logger.info('Product ingestion progress', {
            processed: result.processed,
            total: products.length,
            inserted: result.inserted,
            updated: result.updated
          }, 'affiliate-ingestion');
        }

      } catch (error) {
        const errorMessage = `Error processing product ${product.externalId}: ${error}`;
        result.errors.push(errorMessage);
        logger.error('Product ingestion error', error, 'affiliate-ingestion');
        
        // Continue processing other products
        continue;
      }
    }

    result.success = result.errors.length < products.length * 0.1; // Allow up to 10% failures

    logger.info('Product ingestion completed', {
      processed: result.processed,
      inserted: result.inserted,
      updated: result.updated,
      errors: result.errors.length,
      success: result.success
    }, 'affiliate-ingestion');

    return result;
  }

  /**
   * Enhance product data using AI analysis
   */
  private async enhanceProductWithAI(product: AffiliateProduct): Promise<AffiliateProduct> {
    try {
      if (!this.openAIApiKey) {
        // Return product without AI enhancement if no API key
        return {
          ...product,
          fashionRelevanceScore: 0.5,
          qualityScore: 0.5
        };
      }

      const prompt = this.buildProductAnalysisPrompt(product);
      
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.openAIApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4-turbo-preview',
          messages: [
            {
              role: 'system',
              content: 'You are a fashion product analyst AI that enhances product data with intelligent categorization and scoring. Always respond with valid JSON.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          functions: [
            {
              name: 'enhance_fashion_product',
              description: 'Enhance a fashion product with AI analysis',
              parameters: {
                type: 'object',
                properties: {
                  category: { type: 'string', description: 'Refined product category' },
                  subcategory: { type: 'string', description: 'Specific subcategory' },
                  colors: { type: 'array', items: { type: 'string' }, description: 'Detected colors' },
                  styleTags: { type: 'array', items: { type: 'string' }, description: 'Style tags' },
                  materials: { type: 'array', items: { type: 'string' }, description: 'Detected materials' },
                  fashionRelevanceScore: { type: 'number', minimum: 0, maximum: 1, description: 'Fashion relevance score' },
                  qualityScore: { type: 'number', minimum: 0, maximum: 1, description: 'Product quality score' },
                  targetGender: { type: 'string', enum: ['men', 'women', 'unisex'], description: 'Target gender' },
                  ageGroup: { type: 'string', enum: ['kids', 'teens', 'adults', 'seniors'], description: 'Target age group' },
                  occasions: { type: 'array', items: { type: 'string' }, description: 'Suitable occasions' },
                  seasons: { type: 'array', items: { type: 'string' }, description: 'Suitable seasons' }
                },
                required: ['fashionRelevanceScore', 'qualityScore']
              }
            }
          ],
          function_call: { name: 'enhance_fashion_product' },
          temperature: 0.3,
          max_tokens: 800
        })
      });

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status}`);
      }

      const data = await response.json();
      const functionCall = data.choices[0]?.message?.function_call;
      
      if (functionCall?.arguments) {
        const enhancement = JSON.parse(functionCall.arguments);
        
        return {
          ...product,
          category: enhancement.category || product.category,
          subcategory: enhancement.subcategory || product.subcategory,
          colors: enhancement.colors || product.colors || [],
          styleTags: enhancement.styleTags || product.styleTags || [],
          materials: enhancement.materials || product.materials || [],
          fashionRelevanceScore: enhancement.fashionRelevanceScore,
          qualityScore: enhancement.qualityScore
        };
      }

      throw new Error('No function call response from GPT-4');

    } catch (error) {
      logger.error('AI product enhancement failed', error, 'affiliate-ingestion');
      
      // Return product with default scores if AI enhancement fails
      return {
        ...product,
        fashionRelevanceScore: this.calculateBasicRelevanceScore(product),
        qualityScore: 0.5
      };
    }
  }

  /**
   * Insert or update product in database
   */
  private async upsertProduct(product: AffiliateProduct): Promise<{ isNewProduct: boolean }> {
    try {
      // Check if product already exists
      const { data: existingProduct, error: findError } = await supabase
        .from('affiliate_products')
        .select('id')
        .eq('external_id', product.externalId)
        .eq('affiliate_network', product.affiliateNetwork)
        .single();

      if (findError && findError.code !== 'PGRST116') {
        throw findError;
      }

      const productData = {
        external_id: product.externalId,
        affiliate_network: product.affiliateNetwork,
        advertiser_name: product.advertiserName,
        name: product.name,
        description: product.description,
        brand: product.brand,
        category: product.category,
        subcategory: product.subcategory,
        price: product.price,
        original_price: product.originalPrice,
        currency: product.currency || 'USD',
        discount_percentage: product.discountPercentage || 0,
        image_url: product.imageUrl,
        additional_images: product.additionalImages || [],
        affiliate_url: product.affiliateUrl,
        commission_rate: product.commissionRate,
        commission_type: product.commissionType || 'percentage',
        colors: product.colors || [],
        sizes: product.sizes || [],
        materials: product.materials || [],
        style_tags: product.styleTags || [],
        fashion_relevance_score: product.fashionRelevanceScore,
        quality_score: product.qualityScore,
        popularity_score: product.popularityScore || 0,
        is_active: true,
        in_stock: true,
        last_verified: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (existingProduct) {
        // Update existing product
        const { error: updateError } = await supabase
          .from('affiliate_products')
          .update(productData)
          .eq('id', existingProduct.id);

        if (updateError) throw updateError;
        
        return { isNewProduct: false };
      } else {
        // Insert new product
        const { error: insertError } = await supabase
          .from('affiliate_products')
          .insert(productData);

        if (insertError) throw insertError;
        
        return { isNewProduct: true };
      }

    } catch (error) {
      logger.error('Database upsert failed', error, 'affiliate-ingestion');
      throw error;
    }
  }

  /**
   * Search affiliate products from popular fashion retailers
   */
  async searchFashionProducts(
    query: string, 
    options: {
      category?: string;
      priceRange?: { min: number; max: number };
      limit?: number;
    } = {}
  ): Promise<AffiliateProduct[]> {
    try {
      // This is a mock implementation - replace with actual affiliate API calls
      const mockProducts = await this.getMockFashionProducts(query, options);
      
      logger.info('Fashion product search completed', {
        query,
        resultCount: mockProducts.length
      }, 'affiliate-search');

      return mockProducts;

    } catch (error) {
      logger.error('Fashion product search failed', error, 'affiliate-search');
      return [];
    }
  }

  /**
   * Get products from Commission Junction
   */
  async getCJProducts(query: string, limit: number = 20): Promise<AffiliateProduct[]> {
    // TODO: Implement actual CJ API integration
    // For now, return mock data
    return this.getMockFashionProducts(query, { limit });
  }

  /**
   * Get products from Amazon Product Advertising API
   */
  async getAmazonProducts(query: string, limit: number = 20): Promise<AffiliateProduct[]> {
    // TODO: Implement actual Amazon API integration
    // For now, return mock data
    return this.getMockFashionProducts(query, { limit });
  }

  /**
   * Utility methods
   */
  private buildProductAnalysisPrompt(product: AffiliateProduct): string {
    return `Analyze this fashion product and enhance its data:

Product Name: ${product.name}
Description: ${product.description || 'N/A'}
Brand: ${product.brand || 'Unknown'}
Category: ${product.category || 'Unknown'}
Price: ${product.price ? `$${product.price}` : 'N/A'}

Please analyze and provide:
1. Refined category and subcategory
2. Colors present in the product
3. Style tags (e.g., casual, formal, vintage, modern)
4. Materials (if mentioned or inferable)
5. Fashion relevance score (0-1) - how relevant is this to fashion/style
6. Quality score (0-1) - based on brand, price, description quality
7. Target gender and age group
8. Suitable occasions and seasons

Focus on accuracy and fashion industry standards.`;
  }

  private calculateBasicRelevanceScore(product: AffiliateProduct): number {
    let score = 0.5; // Base score

    // Category relevance
    const fashionCategories = ['dress', 'shirt', 'pants', 'shoes', 'accessory', 'bag', 'jewelry'];
    if (product.category && fashionCategories.some(cat => 
      product.category!.toLowerCase().includes(cat)
    )) {
      score += 0.2;
    }

    // Brand presence
    if (product.brand && product.brand.trim().length > 0) {
      score += 0.1;
    }

    // Description quality
    if (product.description && product.description.length > 50) {
      score += 0.1;
    }

    // Price reasonableness
    if (product.price && product.price > 10 && product.price < 1000) {
      score += 0.1;
    }

    return Math.min(score, 1.0);
  }

  private async getMockFashionProducts(query: string, options: any): Promise<AffiliateProduct[]> {
    // Mock fashion products for testing
    const mockProducts: AffiliateProduct[] = [
      {
        externalId: `mock-${Date.now()}-1`,
        affiliateNetwork: 'cj',
        advertiserName: 'Fashion Forward',
        name: `Stylish ${query} - Premium Collection`,
        description: `High-quality ${query} perfect for any occasion. Made with premium materials and designed for comfort and style.`,
        brand: 'StyleCo',
        category: this.inferCategoryFromQuery(query),
        price: 89.99,
        originalPrice: 119.99,
        discountPercentage: 25,
        imageUrl: 'https://example.com/mock-product-1.jpg',
        affiliateUrl: `https://example.com/affiliate/${Date.now()}-1`,
        commissionRate: 8.5,
        commissionType: 'percentage',
        colors: this.extractColorsFromQuery(query),
        styleTags: ['modern', 'versatile', 'premium'],
        fashionRelevanceScore: 0.85,
        qualityScore: 0.80
      },
      {
        externalId: `mock-${Date.now()}-2`,
        affiliateNetwork: 'amazon',
        advertiserName: 'Amazon Fashion',
        name: `Essential ${query} - Everyday Comfort`,
        description: `Comfortable and stylish ${query} for daily wear. Great value and quality.`,
        brand: 'ComfortFit',
        category: this.inferCategoryFromQuery(query),
        price: 45.99,
        imageUrl: 'https://example.com/mock-product-2.jpg',
        affiliateUrl: `https://amazon.com/affiliate/${Date.now()}-2`,
        commissionRate: 6.0,
        commissionType: 'percentage',
        colors: this.extractColorsFromQuery(query),
        styleTags: ['casual', 'comfortable', 'everyday'],
        fashionRelevanceScore: 0.75,
        qualityScore: 0.70
      }
    ];

    return mockProducts.slice(0, options.limit || 20);
  }

  private inferCategoryFromQuery(query: string): string {
    const lowerQuery = query.toLowerCase();
    
    if (lowerQuery.includes('dress')) return 'dresses';
    if (lowerQuery.includes('shirt') || lowerQuery.includes('top')) return 'tops';
    if (lowerQuery.includes('pants') || lowerQuery.includes('jeans')) return 'bottoms';
    if (lowerQuery.includes('shoe') || lowerQuery.includes('boot')) return 'shoes';
    if (lowerQuery.includes('bag') || lowerQuery.includes('purse')) return 'accessories';
    
    return 'general';
  }

  private extractColorsFromQuery(query: string): string[] {
    const colors = ['red', 'blue', 'green', 'yellow', 'black', 'white', 'pink', 'purple', 'orange', 'brown'];
    const lowerQuery = query.toLowerCase();
    
    return colors.filter(color => lowerQuery.includes(color));
  }

  /**
   * Batch process products from external sources
   */
  async batchIngestFromSources(queries: string[]): Promise<ProductIngestionResult> {
    const allProducts: AffiliateProduct[] = [];

    for (const query of queries) {
      try {
        // Get products from multiple sources
        const [cjProducts, amazonProducts] = await Promise.all([
          this.getCJProducts(query, 10),
          this.getAmazonProducts(query, 10)
        ]);

        allProducts.push(...cjProducts, ...amazonProducts);

      } catch (error) {
        logger.error(`Failed to fetch products for query: ${query}`, error, 'affiliate-ingestion');
      }
    }

    // Remove duplicates based on name similarity
    const uniqueProducts = this.deduplicateProducts(allProducts);

    // Ingest all products
    return this.ingestProducts(uniqueProducts);
  }

  private deduplicateProducts(products: AffiliateProduct[]): AffiliateProduct[] {
    const seen = new Set();
    return products.filter(product => {
      const key = `${product.name.toLowerCase()}_${product.brand}_${product.price}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }
}

export const affiliateProductService = new AffiliateProductService();
export default affiliateProductService;