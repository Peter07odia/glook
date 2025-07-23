// Product Enrichment Service
// Combines URL analysis and Firecrawl scraping to enrich fashion search results

import { FashionSearchResult } from './basicFashionSearch';
import { productURLAnalyzer } from './productUrlAnalyzer';
import { firecrawlProductService, EnrichedProductData, FirecrawlScrapeResult } from './firecrawlProductService';

export interface EnrichedFashionResult extends FashionSearchResult {
  enriched?: boolean;
  enrichedData?: EnrichedProductData;
  urlAnalysis?: {
    isProduct: boolean;
    confidence: number;
    siteName?: string;
    extractedData?: any;
  };
  scrapingStatus?: 'pending' | 'success' | 'failed' | 'skipped';
  scrapingError?: string;
}

export interface EnrichmentOptions {
  enableScraping?: boolean;
  maxProductsToScrape?: number;
  minUrlConfidence?: number;
  useCache?: boolean;
  scrapingStrategy?: 'selective' | 'all' | 'none';
}

export interface EnrichmentResult {
  results: EnrichedFashionResult[];
  stats: {
    total: number;
    urlAnalyzed: number;
    productsDetected: number;
    scraped: number;
    enriched: number;
    failed: number;
    cached: number;
  };
}

export class ProductEnrichmentService {
  
  async enrichSearchResults(
    results: FashionSearchResult[], 
    options: EnrichmentOptions = {}
  ): Promise<EnrichmentResult> {
    const {
      enableScraping = true,
      maxProductsToScrape = 5,
      minUrlConfidence = 0.4,
      useCache = true,
      scrapingStrategy = 'selective'
    } = options;

    console.log('🔧 Starting product enrichment:', {
      resultCount: results.length,
      enableScraping,
      maxProductsToScrape,
      strategy: scrapingStrategy
    });

    const enrichedResults: EnrichedFashionResult[] = [];
    const stats = {
      total: results.length,
      urlAnalyzed: 0,
      productsDetected: 0,
      scraped: 0,
      enriched: 0,
      failed: 0,
      cached: 0
    };

    // Phase 1: URL Analysis for all results
    for (const result of results) {
      const enrichedResult: EnrichedFashionResult = { ...result };

      if (result.url) {
        try {
          const urlAnalysis = productURLAnalyzer.analyzeURL(result.url);
          enrichedResult.urlAnalysis = {
            isProduct: urlAnalysis.isProduct,
            confidence: urlAnalysis.confidence,
            siteName: urlAnalysis.siteName,
            extractedData: urlAnalysis.extractedData
          };
          stats.urlAnalyzed++;

          if (urlAnalysis.isProduct) {
            stats.productsDetected++;
          }

          console.log(`🔍 URL Analysis for ${urlAnalysis.siteName}:`, {
            url: result.url.substring(0, 50) + '...',
            isProduct: urlAnalysis.isProduct,
            confidence: urlAnalysis.confidence.toFixed(2),
            indicators: urlAnalysis.indicators.slice(0, 3)
          });

        } catch (error) {
          console.warn('URL analysis failed:', error);
        }
      }

      enrichedResults.push(enrichedResult);
    }

    // Phase 2: Selective scraping based on strategy
    if (enableScraping && firecrawlProductService.isConfigured()) {
      const candidatesForScraping = this.selectScrapingCandidates(
        enrichedResults,
        scrapingStrategy,
        maxProductsToScrape,
        minUrlConfidence
      );

      console.log(`🕷️ Selected ${candidatesForScraping.length} products for scraping`);

      // Scrape products with rate limiting
      const scrapingResults = await firecrawlProductService.scrapeMultipleProducts(
        candidatesForScraping.map(result => result.url!),
        3, // Max 3 concurrent requests
        1500 // 1.5 second delay between batches
      );

      // Apply scraping results
      for (let i = 0; i < candidatesForScraping.length; i++) {
        const candidate = candidatesForScraping[i];
        const scrapingResult = scrapingResults[i];

        if (scrapingResult && scrapingResult.result.success) {
          this.applyEnrichedData(candidate, scrapingResult.result);
          stats.scraped++;
          if (scrapingResult.result.cached) {
            stats.cached++;
          }
          stats.enriched++;
        } else {
          candidate.scrapingStatus = 'failed';
          candidate.scrapingError = scrapingResult?.result.error;
          stats.failed++;
        }
      }
    } else {
      console.log('⏭️ Scraping disabled or not configured');
    }

    console.log('✅ Product enrichment completed:', stats);

    return {
      results: enrichedResults,
      stats
    };
  }

  private selectScrapingCandidates(
    results: EnrichedFashionResult[],
    strategy: EnrichmentOptions['scrapingStrategy'],
    maxProducts: number,
    minConfidence: number
  ): EnrichedFashionResult[] {
    
    let candidates = results.filter(result => 
      result.url && 
      result.urlAnalysis?.isProduct &&
      result.urlAnalysis.confidence >= minConfidence
    );

    switch (strategy) {
      case 'all':
        // Scrape all detected products (up to max)
        return candidates.slice(0, maxProducts);

      case 'selective':
        // Prioritize high-confidence products from known retailers
        candidates = candidates
          .sort((a, b) => {
            const aScore = this.calculateScrapingPriority(a);
            const bScore = this.calculateScrapingPriority(b);
            return bScore - aScore;
          })
          .slice(0, maxProducts);
        return candidates;

      case 'none':
      default:
        return [];
    }
  }

  private calculateScrapingPriority(result: EnrichedFashionResult): number {
    let score = 0;

    // URL confidence
    score += (result.urlAnalysis?.confidence || 0) * 40;

    // Site reputation bonus
    const knownSites = ['amazon', 'nordstrom', 'macys', 'zara', 'nike', 'adidas'];
    const siteName = result.urlAnalysis?.siteName?.toLowerCase() || '';
    if (knownSites.some(site => siteName.includes(site))) {
      score += 20;
    }

    // Has brand information
    if (result.brand) {
      score += 15;
    }

    // Has price information
    if (result.price) {
      score += 10;
    }

    // Relevance score
    score += (result.relevanceScore || 0) * 15;

    // Penalty for missing key info
    if (!result.image) {
      score -= 10;
    }

    return score;
  }

  private applyEnrichedData(
    result: EnrichedFashionResult, 
    scrapingResult: FirecrawlScrapeResult
  ): void {
    if (!scrapingResult.success || !scrapingResult.data) {
      result.scrapingStatus = 'failed';
      result.scrapingError = scrapingResult.error;
      return;
    }

    const enrichedData = scrapingResult.data;
    result.enriched = true;
    result.enrichedData = enrichedData;
    result.scrapingStatus = scrapingResult.cached ? 'success' : 'success';

    // Update main fields with enriched data (prefer enriched over original)
    if (enrichedData.title && enrichedData.title.length > result.title.length) {
      result.title = enrichedData.title;
    }

    if (enrichedData.brand && !result.brand) {
      result.brand = enrichedData.brand;
    }

    if (enrichedData.price && !result.price) {
      result.price = enrichedData.price;
    }

    if (enrichedData.originalPrice && !result.originalPrice) {
      result.originalPrice = enrichedData.originalPrice;
    }

    if (enrichedData.discount && !result.discount) {
      result.discount = enrichedData.discount;
    }

    // Use first high-quality image if current image is missing or low quality
    if (enrichedData.images.length > 0) {
      const bestImage = enrichedData.images[0];
      console.log('🖼️ Image selection:', {
        originalImage: result.image?.substring(0, 50) + '...',
        enrichedImages: enrichedData.images.length,
        bestEnrichedImage: bestImage?.substring(0, 50) + '...',
        willUseEnriched: !result.image || this.isImageBetter(bestImage, result.image)
      });
      
      if (!result.image || this.isImageBetter(bestImage, result.image)) {
        result.image = bestImage;
      }
    }

    // Enhance description
    if (enrichedData.description && 
        (!result.description || enrichedData.description.length > result.description.length)) {
      result.description = enrichedData.description;
    }

    console.log(`✨ Enriched product from ${result.urlAnalysis?.siteName}:`, {
      title: enrichedData.title,
      price: enrichedData.price,
      images: enrichedData.images.length,
      variants: enrichedData.variants?.length || 0,
      cached: scrapingResult.cached
    });
  }

  private isImageBetter(newImage: string, currentImage: string): boolean {
    // Simple heuristics for image quality
    // Prefer https over http
    if (newImage.startsWith('https://') && currentImage.startsWith('http://')) {
      return true;
    }

    // Prefer higher resolution indicators
    const highResIndicators = ['large', 'zoom', 'detail', '800', '1000', '1200'];
    const newHasHighRes = highResIndicators.some(indicator => 
      newImage.toLowerCase().includes(indicator));
    const currentHasHighRes = highResIndicators.some(indicator => 
      currentImage.toLowerCase().includes(indicator));

    if (newHasHighRes && !currentHasHighRes) {
      return true;
    }

    // Prefer product images over thumbnails
    const thumbIndicators = ['thumb', 'small', 'mini', '150', '200'];
    const newIsThumb = thumbIndicators.some(indicator => 
      newImage.toLowerCase().includes(indicator));
    const currentIsThumb = thumbIndicators.some(indicator => 
      currentImage.toLowerCase().includes(indicator));

    if (!newIsThumb && currentIsThumb) {
      return true;
    }

    return false;
  }

  // Get enhanced product details for modal display
  getEnhancedProductDetails(result: EnrichedFashionResult) {
    if (!result.enriched || !result.enrichedData) {
      return null;
    }

    const data = result.enrichedData;

    return {
      images: data.images,
      variants: data.variants,
      features: data.features,
      specifications: data.specifications,
      rating: data.rating,
      reviewCount: data.reviewCount,
      availability: data.availability,
      sizes: data.sizes,
      colors: data.colors,
      scrapedAt: data.scrapedAt
    };
  }

  // Quick enrichment for single product (used in modals)
  async enrichSingleProduct(
    result: FashionSearchResult,
    useCache: boolean = true
  ): Promise<EnrichedFashionResult> {
    const enrichmentResult = await this.enrichSearchResults([result], {
      enableScraping: true,
      maxProductsToScrape: 1,
      minUrlConfidence: 0.3,
      useCache,
      scrapingStrategy: 'all'
    });

    return enrichmentResult.results[0];
  }

  // Utility to check if a result has rich data
  hasRichData(result: EnrichedFashionResult): boolean {
    return Boolean(
      result.enriched && 
      result.enrichedData && 
      (result.enrichedData.images.length > 1 || 
       result.enrichedData.variants?.length || 
       result.enrichedData.features?.length)
    );
  }
}

// Export singleton instance
export const productEnrichmentService = new ProductEnrichmentService();