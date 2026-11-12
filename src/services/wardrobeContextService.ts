/**
 * Wardrobe Context Service
 * Builds a concise wardrobe summary for injection into Emma's AI context.
 * Provides category counts + notable items so Emma can reference real wardrobe pieces.
 */

import { searchItemToWardrobeService, SavedWardrobeItem } from './searchItemToWardrobeService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { impliedGenderFromGarment } from '../features/stylist/attributes/garmentGender';
import {
  inferGenderSignalFromText,
  normalizeItemTarget,
  type ItemTarget,
} from '../lib/personalization';

const CACHE_KEY = 'wardrobe_context_cache';
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

export interface WardrobeContext {
  /** Total wardrobe item count */
  totalItems: number;
  /** Items grouped by category with counts */
  categories: Record<string, number>;
  /** Notable items by category (up to 3 per category with name + brand) */
  notableItems: Record<string, string[]>;
  /** Full summary string ready for prompt injection */
  summary: string;
}

/** Rich item representation including AI-analyzed metadata */
export interface RichWardrobeItem {
  id: string;
  name: string;
  brand?: string;
  category: string;
  metadata?: {
    colors?: { primary?: string; secondary?: string };
    materials?: string[];
    patterns?: string[];
    occasions?: string[];
    seasons?: string[];
    styles?: string[];
    fitType?: string;
  };
}

interface ContextCache {
  context: WardrobeContext;
  fetchedAt: number;
}

/**
 * Category labels for readable output
 */
const CATEGORY_LABELS: Record<string, string> = {
  tops: 'Tops',
  bottoms: 'Bottoms',
  dresses: 'Dresses',
  outerwear: 'Outerwear/Jackets',
  footwear: 'Shoes',
  accessories: 'Accessories',
  uncategorized: 'Other'
};

export interface RichSummaryOptions {
  /** Keep only items whose gender_target is in this list (unknown/missing always kept). */
  allowedGenders?: ItemTarget[];
}

/** Extract compact metadata string from a wardrobe item's style_attributes */
function extractMetadataForItem(item: any): string {
  const cat = item.style_attributes?.categorization;
  if (!cat) return '';

  const parts: string[] = [];
  if (cat.colors?.primary) parts.push(`colors: ${[cat.colors.primary, cat.colors.secondary].filter(Boolean).join('/')}`);
  if (cat.materials?.length) parts.push(`materials: ${cat.materials.slice(0, 2).join(', ')}`);
  if (cat.patterns?.length) parts.push(`patterns: ${cat.patterns.slice(0, 2).join(', ')}`);
  if (cat.occasions?.length) parts.push(`occasions: ${cat.occasions.slice(0, 3).join(', ')}`);
  if (cat.seasons?.length) parts.push(`seasons: ${cat.seasons.join(', ')}`);
  if (cat.styles?.length) parts.push(`styles: ${cat.styles.slice(0, 2).join(', ')}`);

  return parts.length > 0 ? ` [${parts.join(', ')}]` : '';
}

/**
 * True when an item is allowed under the gender filter. If old wardrobe data
 * has no stored target, explicit words such as "Men's" or "Women's" in its
 * title are used before treating it as genuinely unknown.
 */
export function isGenderAllowed(
  gender: string | undefined | null,
  allowed: readonly ItemTarget[] | undefined,
  ...textFragments: Array<string | null | undefined>
): boolean {
  if (!allowed) return true;
  const storedTarget = normalizeItemTarget(gender);
  let effectiveTarget = storedTarget === 'unknown'
    ? inferGenderSignalFromText(...textFragments)
    : storedTarget;
  if (effectiveTarget === 'unknown') {
    // No tag and no gender words: a skirt or heels still implies womenswear, a tie menswear.
    effectiveTarget = impliedGenderFromGarment(textFragments.filter(Boolean).join(' ')) ?? 'unknown';
  }
  return effectiveTarget === 'unknown' || allowed.includes(effectiveTarget);
}

/** Pure prompt-text builder. Exported for testing and reuse. */
export function formatRichSummary(
  items: SavedWardrobeItem[],
  options: RichSummaryOptions
): string | null {
  if (!items.length) return 'User has no wardrobe items saved yet.';

  const allowed = options.allowedGenders;
  const visible = items.filter(item => isGenderAllowed(
    item.gender_target,
    allowed,
    item.name,
    item.ai_analysis?.description,
  ));

  if (!visible.length) return 'User has no wardrobe items saved yet.';

  const byCategory: Record<string, SavedWardrobeItem[]> = {};
  for (const item of visible) {
    const cat = item.category_type || 'uncategorized';
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(item);
  }

  const parts: string[] = [`User's wardrobe (${visible.length} items):`];
  const RICH_CAP = 5;
  const COMPACT_CAP = 25;

  for (const [category, catItems] of Object.entries(byCategory)) {
    const label = CATEGORY_LABELS[category] || category;
    parts.push(`\n${label} (${catItems.length}):`);

    const richItems = catItems.slice(0, RICH_CAP);
    for (const item of richItems) {
      const name = item.brand ? `${item.brand} ${item.name}` : item.name;
      const meta = extractMetadataForItem(item);
      // Short id tag so the model can cite the exact owned piece it means.
      const idTag = item.id ? ` #${item.id.slice(0, 8)}` : '';
      parts.push(`- ${name}${meta}${idTag}`);
    }

    const compactItems = catItems.slice(RICH_CAP, RICH_CAP + COMPACT_CAP);
    if (compactItems.length) {
      const compact = compactItems
        .map(item => {
          const color = item.style_attributes?.categorization?.colors?.primary;
          return color ? `${item.name} (${color})` : item.name;
        })
        .join('; ');
      parts.push(`  Also available: ${compact}`);
    }

    const overflow = catItems.length - RICH_CAP - compactItems.length;
    if (overflow > 0) {
      parts.push(`  ...and ${overflow} more`);
    }
  }

  return parts.join('\n');
}

class WardrobeContextService {
  /**
   * Get wardrobe context for a user. Returns null if no items or not signed in.
   */
  async getContext(userId: string): Promise<WardrobeContext | null> {
    if (!userId) return null;

    const cached = await this.getCached(userId);
    if (cached) return cached;

    return this.buildContext(userId);
  }

  /**
   * Get a prompt-ready summary string.
   * e.g. "User's wardrobe (12 items): Tops: 4 (Navy Blazer, White Oxford, ...) ..."
   */
  async getSummary(userId: string): Promise<string | null> {
    const context = await this.getContext(userId);
    return context?.summary || null;
  }

  /**
   * Get a rich wardrobe summary for weekly planning contexts.
   * Includes AI-analyzed metadata (colors, materials, patterns, occasions, seasons)
   * for up to 5 items per category, with remaining items summarized as count.
   */
  async getRichSummary(userId: string, options: RichSummaryOptions = {}): Promise<string | null> {
    if (!userId) return null;
    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);
      return formatRichSummary(items, options);
    } catch (error) {
      console.error('Failed to build rich wardrobe summary:', error);
      return null;
    }
  }

  /**
   * Get structured rich item data for use by the style rules engine.
   */
  async getRichItems(userId: string, options: RichSummaryOptions = {}): Promise<RichWardrobeItem[]> {
    if (!userId) return [];

    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);
      return items
        .filter(item => isGenderAllowed(
          item.gender_target,
          options.allowedGenders,
          item.name,
          item.ai_analysis?.description,
        ))
        .map(item => {
          const cat = item.style_attributes?.categorization;
          return {
            id: item.id,
            name: item.name,
            brand: item.brand || undefined,
            category: item.category_type || 'uncategorized',
            metadata: cat ? {
              colors: cat.colors ? { primary: cat.colors.primary, secondary: cat.colors.secondary } : undefined,
              materials: cat.materials,
              patterns: cat.patterns,
              occasions: cat.occasions,
              seasons: cat.seasons,
              styles: cat.styles,
              fitType: cat.fitType,
            } : undefined,
          };
        });
    } catch {
      return [];
    }
  }

  /** Force refresh — clears cache */
  async refresh(userId: string): Promise<WardrobeContext | null> {
    const cacheKey = `${CACHE_KEY}_${userId}`;
    await AsyncStorage.removeItem(cacheKey).catch(() => {});
    return this.buildContext(userId);
  }

  private async buildContext(userId: string): Promise<WardrobeContext | null> {
    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);

      if (!items.length) {
        return {
          totalItems: 0,
          categories: {},
          notableItems: {},
          summary: 'User has no wardrobe items saved yet.'
        };
      }

      // Group by category
      const categories: Record<string, number> = {};
      const notableItems: Record<string, string[]> = {};

      for (const item of items) {
        const category = item.category_type || 'uncategorized';
        categories[category] = (categories[category] || 0) + 1;

        // Collect notable items (up to 3 per category)
        if (!notableItems[category]) {
          notableItems[category] = [];
        }
        if (notableItems[category].length < 3) {
          const label = item.brand
            ? `${item.brand} ${item.name}`
            : item.name;
          notableItems[category].push(label);
        }
      }

      // Build readable summary
      const summary = this.formatSummary(items.length, categories, notableItems);

      const context: WardrobeContext = {
        totalItems: items.length,
        categories,
        notableItems,
        summary
      };

      // Cache
      const cacheKey = `${CACHE_KEY}_${userId}`;
      try {
        await AsyncStorage.setItem(cacheKey, JSON.stringify({
          context,
          fetchedAt: Date.now()
        }));
      } catch {}

      return context;
    } catch (error) {
      console.error('Failed to build wardrobe context:', error);
      return null;
    }
  }

  private formatSummary(
    totalItems: number,
    categories: Record<string, number>,
    notableItems: Record<string, string[]>
  ): string {
    const parts: string[] = [];
    parts.push(`User's wardrobe (${totalItems} items):`);

    for (const [category, count] of Object.entries(categories)) {
      const label = CATEGORY_LABELS[category] || category;
      const items = notableItems[category] || [];
      const itemList = items.length ? ` (${items.join(', ')})` : '';
      parts.push(`${label}: ${count}${itemList}`);
    }

    return parts.join('\n');
  }

  private async getCached(userId: string): Promise<WardrobeContext | null> {
    try {
      const cacheKey = `${CACHE_KEY}_${userId}`;
      const raw = await AsyncStorage.getItem(cacheKey);
      if (!raw) return null;

      const cache: ContextCache = JSON.parse(raw);
      if (Date.now() - cache.fetchedAt > CACHE_TTL) {
        await AsyncStorage.removeItem(cacheKey);
        return null;
      }

      return cache.context;
    } catch {
      return null;
    }
  }
}

export const wardrobeContextService = new WardrobeContextService();
