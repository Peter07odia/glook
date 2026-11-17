import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';
import { visionAnalysisService } from './visionAnalysisService';
import { FashionCategory, VisionAnalysisResult } from '../types/vision';
import { ItemTarget, normalizeItemTarget } from '../lib/personalization';
import { detectOutfitSetFromText } from './itemSetDetection';
import { isOnePieceGarment } from '../features/wardrobe/onePiece';
import { buildCategorizationStylist } from '../features/stylist/attributes/visionStylist';
import {
  looksLikeJunkName,
  buildItemDisplayName,
  getConfidentVisibleBrand,
} from './wardrobeNameUtils';
import { getScreenshotProductName } from '../features/wardrobe/screenshotCrop';

export type CategoryType = 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories';

interface CategoryMappingResult {
  categoryType: CategoryType;
  supabaseCategoryName: string;
}

interface CategorizeOptions {
  force?: boolean;
  skipCategoryLookup?: boolean;
  existingStyleAttributes?: Record<string, any> | null;
  /** When set, rename the item from vision analysis if its current name is junk. */
  renameIfJunk?: { currentName: string };
}

interface CategorizeResponse {
  categoryType?: CategoryType;
  supabaseCategoryName?: string;
  analysis?: VisionAnalysisResult;
}

interface AnalysisCategorizationPayload extends CategorizeResponse {
  categoryId?: string | null;
  genderTarget?: ItemTarget;
  styleAttributes: Record<string, any>;
}

const CATEGORY_ICON_MAP: Record<CategoryType, string> = {
  outfit_set: 'package',
  tops: 'shirt',
  bottoms: 'square',
  outerwear: 'jacket',
  dresses: 'dress',
  footwear: 'shoe',
  accessories: 'accessory'
};

const CATEGORY_SORT_ORDER: Record<CategoryType, number> = {
  outfit_set: 0,
  tops: 1,
  bottoms: 2,
  outerwear: 3,
  dresses: 4,
  footwear: 5,
  accessories: 6
};

const asRecord = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : null;

class ItemCategorizationService {
  private categoryCache = new Map<string, string>();

  /**
   * Categorize a fashion item image with Gemini and persist metadata to Supabase
   */
  async categorizeAndUpdateFashionItem(
    fashionItemId: string,
    imageUrl: string,
    options: CategorizeOptions = {}
  ): Promise<CategorizeResponse> {
    try {
      const styleAttributes = options.existingStyleAttributes ?? (await this.fetchStyleAttributes(fashionItemId));
      const existingCategorization = styleAttributes?.categorization;

      if (!options.force && existingCategorization?.status === 'complete') {
        logger.info('Skipping categorization - already completed', { fashionItemId }, 'vision');
        return {
          categoryType: existingCategorization.categoryType,
          supabaseCategoryName: existingCategorization.supabaseCategoryName,
          analysis: existingCategorization.analysis
        };
      }

      const analysisResponse = await visionAnalysisService.analyzeFashionItem(imageUrl);
      if (!analysisResponse.success || !analysisResponse.result) {
        logger.warn('Gemini analysis failed - skipping categorization', {
          fashionItemId,
          errorType: analysisResponse.error?.type,
          errorMessage: analysisResponse.error?.message
        }, 'vision');
        return {};
      }

      const analysis = analysisResponse.result;
      const mapping = this.mapAnalysisToCategory(analysis, styleAttributes);
      const genderTarget = normalizeItemTarget(analysis.genderTarget);

      let supabaseCategoryId: string | null = null;
      if (mapping && !options.skipCategoryLookup) {
        supabaseCategoryId = await this.findOrCreateCategory(mapping);
      }

      const updatedStyleAttributes = this.buildUpdatedStyleAttributes(styleAttributes, analysis, mapping);
      const detectedBrand = getConfidentVisibleBrand(analysis);
      if (detectedBrand && !updatedStyleAttributes.brand) {
        updatedStyleAttributes.brand = detectedBrand;
      }

      const updatePayload: Record<string, any> = {
        style_attributes: updatedStyleAttributes,
        gender_target: genderTarget,
        description: analysis.description.trim(),
      };

      if (options.renameIfJunk && looksLikeJunkName(options.renameIfJunk.currentName)) {
        const brand = updatedStyleAttributes?.brand || styleAttributes?.brand || null;
        // A store screenshot shows the real product title; prefer it.
        const cleanName = getScreenshotProductName(analysis) || buildItemDisplayName(analysis, brand);
        if (cleanName) {
          updatePayload.name = cleanName;
        }
      }

      if (supabaseCategoryId) {
        updatePayload.category_id = supabaseCategoryId;
      }

      const { error } = await supabase
        .from('fashion_items')
        .update(updatePayload)
        .eq('id', fashionItemId);

      if (error) {
        logger.error('Failed to update fashion item categorization', {
          fashionItemId,
          error: error.message
        }, 'vision');
      } else {
        logger.info('Fashion item categorized successfully', {
          fashionItemId,
          categoryType: mapping?.categoryType,
          confidence: analysis.confidence
        }, 'vision');
      }

      return {
        categoryType: mapping?.categoryType,
        supabaseCategoryName: mapping?.supabaseCategoryName,
        analysis
      };
    } catch (error: any) {
      logger.error('Categorization service failed', {
        fashionItemId,
        error: error?.message || error
      }, 'vision');
      return {};
    }
  }

  /**
   * Batch categorize existing fashion items for a user wardrobe
   */
  async categorizeExistingWardrobeItems(
    fashionItemIds: string[],
    imageMap: Record<string, string>,
    styleAttributeMap: Record<string, Record<string, any> | null> = {},
    options: CategorizeOptions = {}
  ): Promise<{
    processed: number;
    updated: number;
    skipped: number;
    failed: number;
  }> {
    let processed = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const itemId of fashionItemIds) {
      processed += 1;
      const imageUrl = imageMap[itemId];
      if (!imageUrl) {
        skipped += 1;
        continue;
      }

      const existingAttributes = styleAttributeMap[itemId];
      const existingCategorization = existingAttributes?.categorization;
      if (!options.force && existingCategorization?.status === 'complete') {
        skipped += 1;
        continue;
      }

      const result = await this.categorizeAndUpdateFashionItem(itemId, imageUrl, {
        ...options,
        existingStyleAttributes: existingAttributes ?? undefined
      });

      if (result.categoryType) {
        updated += 1;
      } else {
        failed += 1;
      }
    }

    return { processed, updated, skipped, failed };
  }

  /**
   * Reuse an existing Gemini analysis to derive category metadata without
   * running a second analysis pass after insert.
   */
  async buildPayloadFromAnalysis(
    analysis: VisionAnalysisResult,
    currentStyleAttributes: Record<string, any> | null = null,
    options: Pick<CategorizeOptions, 'skipCategoryLookup'> = {}
  ): Promise<AnalysisCategorizationPayload> {
    const mapping = this.mapAnalysisToCategory(analysis, currentStyleAttributes);
    const genderTarget = normalizeItemTarget(analysis.genderTarget);

    let categoryId: string | null = null;
    if (mapping && !options.skipCategoryLookup) {
      categoryId = await this.findOrCreateCategory(mapping);
    }

    return {
      categoryId,
      categoryType: mapping?.categoryType,
      supabaseCategoryName: mapping?.supabaseCategoryName,
      genderTarget,
      analysis,
      styleAttributes: this.buildUpdatedStyleAttributes(currentStyleAttributes, analysis, mapping),
    };
  }

  private async fetchStyleAttributes(fashionItemId: string): Promise<Record<string, any> | null> {
    const { data, error } = await supabase
      .from('fashion_items')
      .select('style_attributes')
      .eq('id', fashionItemId)
      .single();

    if (error) {
      logger.error('Failed to fetch style attributes', {
        fashionItemId,
        error: error.message
      }, 'vision');
      return null;
    }

    return asRecord(data?.style_attributes);
  }

  private buildUpdatedStyleAttributes(
    current: Record<string, any> | null,
    analysis: VisionAnalysisResult,
    mapping: CategoryMappingResult | null
  ): Record<string, any> {
    const existing = current ? { ...current } : {};
    const timestamp = new Date().toISOString();
    const genderTarget = normalizeItemTarget(analysis.genderTarget);

    existing.ai_analysis = {
      ...analysis,
      genderTarget,
    };
    existing.categoryType = mapping?.categoryType ?? existing.categoryType;
    if (mapping?.categoryType === 'outfit_set') {
      existing.extraction = {
        ...(existing.extraction || {}),
        kind: 'set',
      };
    } else if (mapping && existing.extraction?.kind === 'set'
        && existing.extraction.composition !== 'detected_set') {
      // Clear a prior automatic false positive along with its category. Keeping
      // kind=set would force the wardrobe reader to undo this correction.
      existing.extraction = { ...existing.extraction, kind: 'piece' };
    }
    if (analysis.photoStyle) {
      existing.photoStyle = analysis.photoStyle;
      existing.photoStyleConfidence = analysis.photoStyleConfidence ?? existing.photoStyleConfidence;
    }

    existing.categorization = {
      status: 'complete',
      updatedAt: timestamp,
      detectedCategory: analysis.category,
      detectedSubCategory: analysis.subCategory,
      categoryType: mapping?.categoryType ?? null,
      supabaseCategoryName: mapping?.supabaseCategoryName ?? null,
      confidence: analysis.confidence,
      genderTarget,
      colors: analysis.colors,
      styles: analysis.styles,
      materials: analysis.materials,
      patterns: analysis.patterns,
      occasions: analysis.occasions,
      seasons: analysis.seasons,
      fitType: analysis.fitType,
      brandHints: analysis.brandHints,
      brandConfidence: analysis.brandConfidence,
      brandEvidence: analysis.brandEvidence,
      description: analysis.description,
      dressType: analysis.dressType,
      photoStyle: analysis.photoStyle,
      photoStyleConfidence: analysis.photoStyleConfidence,
      layeringAttributes: analysis.layeringAttributes,
      stylist: buildCategorizationStylist(analysis),
      analysis
    };

    return existing;
  }

  private mapAnalysisToCategory(
    analysis: VisionAnalysisResult,
    currentStyleAttributes: Record<string, any> | null = null
  ): CategoryMappingResult | null {
    const inferredType = this.determineCategoryType(analysis.category, analysis, currentStyleAttributes);
    if (!inferredType) {
      return null;
    }

    return {
      categoryType: inferredType,
      supabaseCategoryName: this.categoryTypeToSupabaseName(inferredType)
    };
  }

  private determineCategoryType(
    category: FashionCategory,
    analysis: VisionAnalysisResult,
    currentStyleAttributes: Record<string, any> | null = null
  ): CategoryType | null {
    if (currentStyleAttributes?.extraction?.composition === 'detected_set') return 'outfit_set';
    // Search in subCategory, description, AND the item name if available
    const sourceTitle =
      currentStyleAttributes?.source_title ||
      currentStyleAttributes?.title ||
      currentStyleAttributes?.name ||
      currentStyleAttributes?.product_name ||
      currentStyleAttributes?.search_title ||
      null;
    const setDetection = detectOutfitSetFromText({
      name: sourceTitle,
      category,
      subCategory: analysis.subCategory,
      description: analysis.description,
    });

    if (setDetection.isSet) {
      return 'outfit_set';
    }

    // A jumpsuit or romper is worn alone like a dress, whatever top-level
    // category the photo model gave it.
    if (isOnePieceGarment(`${sourceTitle || ''} ${analysis.subCategory || ''}`)) {
      return 'dresses';
    }

    const text = `${sourceTitle || ''} ${analysis.subCategory || ''} ${analysis.description || ''} ${category}`.toLowerCase();
    const includes = (keyword: string) => text.includes(keyword);

    switch (category) {
      case 'tops':
        return 'tops';
      case 'bottoms':
        return 'bottoms';
      case 'outerwear':
        return 'outerwear';
      case 'dress':
        return 'dresses';
      case 'shoes':
        return 'footwear';
      case 'accessories':
        return 'accessories';
      case 'activewear':
      case 'loungewear':
        if (includes('legging') || includes('short') || includes('pants') || includes('jogger') || includes('skirt')) {
          return 'bottoms';
        }
        if (includes('jacket') || includes('hoodie') || includes('sweatshirt')) {
          return 'outerwear';
        }
        return 'tops';
      case 'swimwear':
        if (includes('one-piece') || includes('swimsuit') || includes('monokini')) {
          return 'dresses';
        }
        if (includes('bottom')) {
          return 'bottoms';
        }
        if (includes('rashguard') || includes('top')) {
          return 'tops';
        }
        return 'tops';
      case 'undergarments':
        if (includes('bra') || includes('bralette') || includes('corset') || includes('bodice') || includes('top')) {
          return 'tops';
        }
        if (includes('brief') || includes('underwear') || includes('panty') || includes('boxer') || includes('bottom')) {
          return 'bottoms';
        }
        return 'tops';
      case 'unknown':
      default:
        break;
    }

    // Enhanced keyword detection - Check footwear FIRST (higher priority)
    if (
      includes('shoe') || includes('sneaker') || includes('boot') || includes('heel') ||
      includes('loafer') || includes('sandal') || includes('slipper') || includes('flat') ||
      includes('pump') || includes('wedge') || includes('oxford') || includes('mule') ||
      includes('clog') || includes('espadrille') || includes('footwear')
    ) {
      return 'footwear';
    }

    // Enhanced keyword detection - Check accessories SECOND (before clothing)
    if (
      // Bags - comprehensive list
      includes('bag') || includes('purse') || includes('handbag') || includes('backpack') ||
      includes('clutch') || includes('tote') || includes('satchel') || includes('crossbody') ||
      includes('shoulder bag') || includes('duffle') || includes('messenger') ||
      // Other accessories
      includes('belt') || includes('hat') || includes('cap') || includes('beanie') ||
      includes('scarf') || includes('glove') || includes('sunglass') ||
      includes('earring') || includes('necklace') || includes('bracelet') ||
      includes('ring') || includes('watch') || includes('jewelry') || includes('wallet')
    ) {
      return 'accessories';
    }

    // Clothing keywords (after accessories/footwear)
    if (includes('dress') || includes('gown')) return 'dresses';
    if (includes('skirt')) return 'bottoms';
    if (includes('jacket') || includes('coat') || includes('blazer') || includes('outerwear')) return 'outerwear';
    if (includes('jean') || includes('pant') || includes('trouser') || includes('short') || includes('legging')) return 'bottoms';

    // CRITICAL FIX: Changed fallback from 'tops' to 'accessories'
    // Accessories is a safer default than tops for ambiguous items
    logger.warn('Could not determine category type, defaulting to accessories', {
      category,
      subCategory: analysis.subCategory,
      description: analysis.description?.substring(0, 100)
    }, 'categorization');
    return 'accessories';
  }

  private categoryTypeToSupabaseName(categoryType: CategoryType): string {
    switch (categoryType) {
      case 'outfit_set':
        return 'sets';
      case 'tops':
        return 'tops';
      case 'bottoms':
        return 'bottoms';
      case 'outerwear':
        return 'outerwear';
      case 'dresses':
        return 'dresses';
      case 'footwear':
        return 'footwear';
      case 'accessories':
        return 'accessories';
      default:
        return categoryType;
    }
  }

  private async findOrCreateCategory(mapping: CategoryMappingResult): Promise<string | null> {
    const cacheKey = mapping.supabaseCategoryName.toLowerCase();
    if (this.categoryCache.has(cacheKey)) {
      return this.categoryCache.get(cacheKey) ?? null;
    }

    try {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name')
        .ilike('name', mapping.supabaseCategoryName)
        .limit(1);

      if (error) {
        logger.error('Failed to look up category', { error: error.message }, 'vision');
        return null;
      }

      if (data && data.length > 0) {
        const categoryId = data[0].id;
        this.categoryCache.set(cacheKey, categoryId);
        return categoryId;
      }

      const inserted = await this.createCategory(mapping);
      if (inserted) {
        this.categoryCache.set(cacheKey, inserted);
      }
      return inserted;
    } catch (error: any) {
      logger.error('Category lookup failed', { error: error?.message || error }, 'vision');
      return null;
    }
  }

  private async createCategory(mapping: CategoryMappingResult): Promise<string | null> {
    try {
      const name = this.toTitleCase(mapping.supabaseCategoryName);
      const iconName = CATEGORY_ICON_MAP[mapping.categoryType] ?? 'sparkles';
      const sortOrder = CATEGORY_SORT_ORDER[mapping.categoryType] ?? 99;

      const { data, error } = await supabase
        .from('categories')
        .insert({
          name,
          icon_name: iconName,
          sort_order: sortOrder,
          is_active: true
        })
        .select('id')
        .single();

      if (error) {
        // If category already exists, try to fetch it again
        if ((error as any).code === '23505') {
          const existing = await supabase
            .from('categories')
            .select('id')
            .ilike('name', mapping.supabaseCategoryName)
            .limit(1);

          if (!existing.error && existing.data && existing.data.length > 0) {
            return existing.data[0].id;
          }
        }

        logger.error('Failed to create category', { error: error.message }, 'vision');
        return null;
      }

      return data?.id ?? null;
    } catch (error: any) {
      logger.error('Category creation failed', { error: error?.message || error }, 'vision');
      return null;
    }
  }

  private toTitleCase(value: string): string {
    if (!value) return value;
    return value
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Manually update an item's category (user override)
   * Allows users to correct AI miscategorization
   */
  async manuallyUpdateCategory(
    itemId: string,
    newCategoryType: CategoryType,
    userId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      logger.info('Manually updating item category', { itemId, newCategoryType, userId }, 'categorization');

      // Get the supabase category name for this category type
      const supabaseCategoryName = this.categoryTypeToSupabaseName(newCategoryType);

      // Find or create the category in the database
      const categoryId = await this.findOrCreateCategory({
        categoryType: newCategoryType,
        supabaseCategoryName
      });

      if (!categoryId) {
        return {
          success: false,
          error: 'Failed to find or create category'
        };
      }

      // First, fetch the current style_attributes
      const { data: currentItem, error: fetchError } = await supabase
        .from('fashion_items')
        .select('style_attributes')
        .eq('id', itemId)
        .single();

      if (fetchError) {
        logger.error('Failed to fetch current item', { error: fetchError.message }, 'categorization');
        return {
          success: false,
          error: fetchError.message
        };
      }

      // Merge the new category data with existing style_attributes
      const currentStyleAttributes = asRecord(currentItem?.style_attributes) ?? {};
      const currentExtraction = asRecord(currentStyleAttributes.extraction) ?? {};
      const updatedStyleAttributes = {
        ...currentStyleAttributes,
        categoryType: newCategoryType,
        extraction: newCategoryType === 'outfit_set'
          ? {
              ...currentExtraction,
              kind: 'set',
            }
          : currentStyleAttributes.extraction,
        manualOverride: true,
        manualOverrideAt: new Date().toISOString(),
        manualOverrideBy: userId
      };

      // Update the fashion_items table with new category
      const { error: updateError } = await supabase
        .from('fashion_items')
        .update({
          category_id: categoryId,
          style_attributes: updatedStyleAttributes
        })
        .eq('id', itemId);

      if (updateError) {
        logger.error('Failed to update item category', { error: updateError.message }, 'categorization');
        return {
          success: false,
          error: updateError.message
        };
      }

      logger.info('Item category updated successfully', { itemId, newCategoryType }, 'categorization');

      return {
        success: true
      };

    } catch (error: any) {
      logger.error('Manual category update failed', { error: error?.message || error }, 'categorization');
      return {
        success: false,
        error: error?.message || 'Unknown error occurred'
      };
    }
  }
}

export const itemCategorizationService = new ItemCategorizationService();
export default itemCategorizationService;
