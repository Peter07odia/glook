// Product Enrichment Service
// Provides on-demand enrichment for individual products when the user opens a preview.

export interface EnrichedFashionResult {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  discount?: string;
  image?: string;
  additionalImages?: string[];
  description?: string;
  features?: string[];
  specifications?: Record<string, string>;
  availability?: string;
  sizes?: string[];
  colors?: string[];
  rating?: string;
  reviewCount?: string;
  material?: string;
  care?: string;
  url?: string;
  siteName?: string;
  enrichedData?: {
    images?: string[];
    details?: Record<string, any>;
    [key: string]: any;
  };
  enriched?: boolean;
}

export interface ProductEnrichmentRequest {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  image?: string;
  url: string;
  source: 'web' | 'database';
}

class ProductEnrichmentService {
  private readonly firecrawlEnabled =
    process.env.EXPO_PUBLIC_ENABLE_FIRECRAWL_ENHANCEMENT === 'true';
  private readonly firecrawlApiKey = this.normalizeFirecrawlKey(
    process.env.EXPO_PUBLIC_FIRECRAWL_API_KEY || ''
  );
  private readonly firecrawlBaseUrl = 'https://api.firecrawl.dev/v2';
  private readonly cacheTtl = 1000 * 60 * 60 * 3; // 3 hours
  private readonly cache: Map<string, { timestamp: number; result: EnrichedFashionResult }> =
    new Map();

  /**
   * Enrich a single product with additional details
   */
  async enrichSingleProduct(product: ProductEnrichmentRequest): Promise<EnrichedFashionResult> {
    console.log('🔍 Product enrichment requested for:', product.title);

    const baseResult: EnrichedFashionResult = {
      id: product.id,
      title: product.title,
      brand: product.brand,
      price: product.price,
      image: product.image,
      url: product.url,
      description: product.price
        ? `Product details for ${product.title} - ${product.price}`
        : `Product details for ${product.title}`,
    };

    if (!this.isAvailable()) {
      console.log('ℹ️ Product enrichment unavailable - returning base data');
      return baseResult;
    }

    const cacheKey = product.url;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTtl) {
      console.log('📦 Returning cached enrichment result');
      return this.mergeResults(baseResult, cached.result);
    }

    try {
      const data = await this.callFirecrawlApi(product.url);
      const enriched = this.buildEnrichedResult(baseResult, data);
      if (enriched.enriched) {
        this.cache.set(cacheKey, { timestamp: Date.now(), result: enriched });
      }
      return enriched;
    } catch (error) {
      console.warn('⚠️ Product enrichment failed, returning base result:', error);
      return baseResult;
    }
  }

  /**
   * Check if enrichment is available/configured
   */
  isAvailable(): boolean {
    return this.firecrawlEnabled && !!this.firecrawlApiKey;
  }

  private mergeResults(
    baseResult: EnrichedFashionResult,
    enrichedResult: EnrichedFashionResult
  ): EnrichedFashionResult {
    return {
      ...baseResult,
      ...enrichedResult,
      enrichedData: {
        ...(enrichedResult.enrichedData || {}),
      },
      enriched: enrichedResult.enriched || false,
    };
  }

  private normalizeFirecrawlKey(raw: string): string {
    if (!raw) return '';
    let key = raw.trim();
    if (key.toLowerCase().startsWith('bearer ')) {
      key = key.slice(7).trim();
    }
    if (
      (key.startsWith('"') && key.endsWith('"')) ||
      (key.startsWith("'") && key.endsWith("'"))
    ) {
      key = key.slice(1, -1).trim();
    }
    return key;
  }

  private async callFirecrawlApi(url: string): Promise<any> {
    console.log('🔥 Firecrawl enrichment triggered for URL:', url);

    const response = await fetch(`${this.firecrawlBaseUrl}/scrape`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.firecrawlApiKey}`,
      },
      body: JSON.stringify({
        url,
        formats: ['html', 'markdown'],
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Firecrawl API error: ${response.status} ${response.statusText} - ${errorBody}`
      );
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error(`Firecrawl scraping failed: ${result.error || 'Unknown error'}`);
    }

    return result.data;
  }

  private buildEnrichedResult(
    baseResult: EnrichedFashionResult,
    data: any
  ): EnrichedFashionResult {
    const structuredProduct = this.extractStructuredProduct(data);
    const openGraph =
      data?.metadata?.openGraph || this.extractOpenGraphFromHtml(data?.html) || {};
    const extractedPrice =
      structuredProduct?.price ||
      this.extractPriceFromMetadata(openGraph) ||
      this.extractPriceFromMarkdown(data?.markdown);
    const extractedBrand =
      structuredProduct?.brand ||
      openGraph?.brand ||
      this.extractBrandFromMarkdown(data?.markdown);
    const images = this.collectImages(structuredProduct, openGraph, data);

    const enriched: EnrichedFashionResult = {
      ...baseResult,
      enriched: true,
      brand: extractedBrand || baseResult.brand,
      price: extractedPrice || baseResult.price,
      description:
        structuredProduct?.description || openGraph?.description || baseResult.description,
      image: images[0] || baseResult.image,
      enrichedData: {
        ...baseResult.enrichedData,
        title: structuredProduct?.name || openGraph?.title || baseResult.title,
        brand: extractedBrand || baseResult.brand,
        price: extractedPrice || baseResult.price,
        originalPrice: structuredProduct?.originalPrice,
        availability: structuredProduct?.availability,
        description:
          structuredProduct?.description || openGraph?.description || baseResult.description,
        images,
        features: structuredProduct?.features || [],
        variants: structuredProduct?.variants || [],
        specifications: structuredProduct?.specifications,
      },
    };

    return enriched;
  }

  private extractStructuredProduct(data: any): {
    name?: string;
    brand?: string;
    price?: string;
    originalPrice?: string;
    priceCurrency?: string;
    availability?: string;
    description?: string;
    image?: string | string[];
    images?: string[];
    features?: string[];
    variants?: any[];
    specifications?: Record<string, string>;
  } | null {
    const jsonLdEntries = this.collectJsonLdEntries(data);

    for (const entry of jsonLdEntries) {
      const productNode = this.findProductNode(entry);
      if (productNode) {
        const offers = Array.isArray(productNode.offers)
          ? productNode.offers[0]
          : productNode.offers;
        const price =
          this.normalizePrice(offers?.price, offers?.priceCurrency || offers?.pricecurrency) ||
          this.normalizePrice(productNode.price, productNode.priceCurrency);
        const images = this.normalizeImageArray(productNode.image || productNode.images);

        return {
          name: productNode.name,
          brand: this.extractBrandFromNode(productNode.brand),
          price,
          originalPrice: this.normalizePrice(
            offers?.priceSpecification?.price || offers?.highPrice,
            offers?.priceSpecification?.priceCurrency
          ),
          priceCurrency: offers?.priceCurrency || offers?.pricecurrency,
          availability: offers?.availability,
          description: productNode.description,
          image: images?.[0],
          images,
          features: this.extractFeatures(productNode),
          variants: this.extractVariants(productNode),
          specifications: this.extractSpecifications(productNode),
        };
      }
    }

    return null;
  }

  private collectJsonLdEntries(data: any): any[] {
    const entries: any[] = [];

    const metadataJsonLd = data?.metadata?.jsonld;
    if (metadataJsonLd) {
      if (Array.isArray(metadataJsonLd)) {
        entries.push(...metadataJsonLd);
      } else {
        entries.push(metadataJsonLd);
      }
    }

    if (Array.isArray(data?.jsonld)) {
      entries.push(...data.jsonld);
    }

    const html = data?.html;
    if (typeof html === 'string') {
      const scriptRegex =
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
      let match;
      while ((match = scriptRegex.exec(html)) !== null) {
        try {
          const json = JSON.parse(match[1].trim());
          entries.push(json);
        } catch {
          // Ignore invalid JSON blocks
        }
      }
    }

    return entries;
  }

  private findProductNode(entry: any): any | null {
    if (!entry) return null;

    const types = this.asArray(entry['@type']);
    if (types.some((type) => typeof type === 'string' && type.toLowerCase().includes('product'))) {
      return entry;
    }

    if (Array.isArray(entry['@graph'])) {
      for (const node of entry['@graph']) {
        const result = this.findProductNode(node);
        if (result) return result;
      }
    }

    if (Array.isArray(entry.itemListElement)) {
      for (const element of entry.itemListElement) {
        const result = this.findProductNode(element);
        if (result) return result;
      }
    }

    return null;
  }

  private collectImages(
    structuredProduct: any | null,
    openGraph: any,
    data: any
  ): string[] {
    const images = new Set<string>();

    const structuredImages = this.normalizeImageArray(
      structuredProduct?.images || structuredProduct?.image
    );
    structuredImages.forEach((img) => images.add(img));

    if (Array.isArray(openGraph?.images)) {
      openGraph.images
        .map((img: any) => (typeof img === 'string' ? img : img?.url))
        .filter(Boolean)
        .forEach((img: string) => images.add(img));
    } else if (openGraph?.image) {
      images.add(openGraph.image);
    }

    const mediaImages = Array.isArray(data?.media?.images) ? data.media.images : [];
    mediaImages
      .map((img: any) => (typeof img === 'string' ? img : img?.url))
      .filter(Boolean)
      .forEach((img: string) => images.add(img));

    const markdownImages = this.extractImagesFromMarkdown(data?.markdown);
    markdownImages.forEach((img) => images.add(img));

    return Array.from(images);
  }

  private extractPriceFromMetadata(openGraph: any): string | undefined {
    if (!openGraph) return undefined;
    const price =
      openGraph['product:price:amount'] ||
      openGraph['og:price:amount'] ||
      openGraph.price ||
      openGraph['twitter:data1'];
    const currency =
      openGraph['product:price:currency'] ||
      openGraph['og:price:currency'] ||
      openGraph.currency ||
      openGraph['twitter:label1'];

    return this.normalizePrice(price, currency);
  }

  private extractPriceFromMarkdown(markdown?: string): string | undefined {
    if (!markdown) return undefined;
    const pricePattern =
      /\$[\d,]+(?:\.\d{2})?|\bUSD\s*[\d,]+(?:\.\d{2})?\b|\b£[\d,]+(?:\.\d{2})?\b|\b€[\d,]+(?:\.\d{2})?\b/;
    const match = markdown.match(pricePattern);
    return match ? match[0] : undefined;
  }

  private extractImagesFromMarkdown(markdown?: string): string[] {
    if (!markdown) return [];
    const images: string[] = [];
    const regex = /!\[[^\]]*\]\((https?:\/\/[^\)]+)\)/g;
    let match;
    while ((match = regex.exec(markdown)) !== null) {
      images.push(match[1]);
    }
    return images;
  }

  private extractBrandFromMarkdown(markdown?: string): string | undefined {
    if (!markdown) return undefined;
    const brandPattern = /brand[:\s]+([A-Za-z0-9&'’\-\s]+)/i;
    const match = markdown.match(brandPattern);
    return match ? match[1].trim() : undefined;
  }

  private extractOpenGraphFromHtml(html?: string): Record<string, any> | undefined {
    if (!html) return undefined;

    const metaTags = this.extractMetaTags(html);
    const openGraph: Record<string, any> = {};

    Object.entries(metaTags).forEach(([key, value]) => {
      if (key.startsWith('og:') || key.startsWith('product:') || key.startsWith('twitter:')) {
        openGraph[key] = value;
      }
    });

    return Object.keys(openGraph).length > 0 ? openGraph : undefined;
  }

  private extractMetaTags(html: string): Record<string, string> {
    const meta: Record<string, string> = {};

    const tagRegex = /<meta\s+[^>]*>/gi;
    const attrRegex = /(name|property|content)\s*=\s*["']([^"']*)["']/gi;

    const tags = html.match(tagRegex);
    if (!tags) return meta;

    for (const tag of tags) {
      let match: RegExpExecArray | null;
      let name: string | null = null;
      let content: string | null = null;
      attrRegex.lastIndex = 0;

      while ((match = attrRegex.exec(tag)) !== null) {
        const attrName = match[1].toLowerCase();
        const attrValue = match[2].trim();
        if (attrName === 'name' || attrName === 'property') {
          name = attrValue;
        } else if (attrName === 'content') {
          content = attrValue;
        }
      }

      if (name && content) {
        meta[name] = content;
      }
    }

    return meta;
  }

  private extractBrandFromNode(brandNode: any): string | undefined {
    if (!brandNode) return undefined;

    if (typeof brandNode === 'string') {
      return brandNode;
    }

    if (typeof brandNode === 'object') {
      if (typeof brandNode.name === 'string') {
        return brandNode.name;
      }
      if (typeof brandNode['@id'] === 'string') {
        return brandNode['@id'].split('/').pop();
      }
    }

    return undefined;
  }

  private extractFeatures(productNode: any): string[] | undefined {
    const features = new Set<string>();
    const featureProps = ['feature', 'features', 'description', 'highlights', 'bulletPoints'];

    featureProps.forEach((prop) => {
      const value = productNode?.[prop];
      if (!value) return;
      if (Array.isArray(value)) {
        value.filter((item) => typeof item === 'string').forEach((item) => features.add(item));
      } else if (typeof value === 'string') {
        features.add(value);
      }
    });

    return features.size > 0 ? Array.from(features) : undefined;
  }

  private extractVariants(productNode: any): any[] | undefined {
    const variants = this.asArray(productNode?.offers)
      .filter((offer) => offer?.sku || offer?.name || offer?.description)
      .map((offer) => ({
        id: offer?.sku || offer?.gtin || offer?.mpn,
        name: offer?.name || offer?.description || 'Variant',
        price: this.normalizePrice(offer?.price, offer?.priceCurrency || offer?.pricecurrency),
        image: Array.isArray(offer?.image) ? offer.image[0] : offer?.image,
        availability: offer?.availability,
        attributes: this.extractVariantAttributes(offer),
      }));

    return variants.length > 0 ? variants : undefined;
  }

  private extractVariantAttributes(offer: any): Record<string, string> {
    const attributes: Record<string, string> = {};
    const attributeFields = ['color', 'size', 'material', 'pattern'];

    attributeFields.forEach((field) => {
      const value = offer?.[field];
      if (typeof value === 'string' && value.trim()) {
        attributes[field] = value.trim();
      }
    });

    return attributes;
  }

  private extractSpecifications(productNode: any): Record<string, string> | undefined {
    const specs: Record<string, string> = {};

    if (Array.isArray(productNode?.additionalProperty)) {
      productNode.additionalProperty.forEach((prop: any) => {
        const name = prop?.name;
        const value = prop?.value;
        if (typeof name === 'string' && typeof value === 'string') {
          specs[name] = value;
        }
      });
    }

    if (Array.isArray(productNode?.material)) {
      specs.Material = productNode.material.join(', ');
    } else if (typeof productNode?.material === 'string') {
      specs.Material = productNode.material;
    }

    return Object.keys(specs).length > 0 ? specs : undefined;
  }

  private normalizePrice(amount?: any, currency?: any): string | undefined {
    if (amount === undefined || amount === null) return undefined;

    const cleanAmount =
      typeof amount === 'number'
        ? amount.toFixed(2)
        : String(amount).replace(/[^\d.,]/g, '').trim();

    if (!cleanAmount) return undefined;

    const currencyCode = typeof currency === 'string' ? currency.trim().toUpperCase() : '';

    if (!currencyCode || currencyCode === '$' || currencyCode === 'USD') {
      return cleanAmount.startsWith('$') ? cleanAmount : `$${cleanAmount}`;
    }

    if (cleanAmount.includes(currencyCode)) {
      return cleanAmount;
    }

    return `${currencyCode} ${cleanAmount}`;
  }

  private normalizeImageArray(value: any): string[] {
    if (!value) return [];
    if (Array.isArray(value)) {
      return value.filter((item) => typeof item === 'string');
    }
    if (typeof value === 'string') {
      return [value];
    }
    return [];
  }

  private asArray<T>(value: T | T[] | undefined): T[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }
}

export const productEnrichmentService = new ProductEnrichmentService();
