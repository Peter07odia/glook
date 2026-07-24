/**
 * Enriches parsed plan items with real wardrobe data and web search images.
 * Matches [w:Item Name | Brand] tags against the user's saved wardrobe items
 * using fuzzy name matching with brand as a tiebreaker.
 * Enriches [s:Item Name] suggestion items with web search product images.
 */

import { OutfitItem, PlannedOutfit } from '../planner/types';
import { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import { ItemChip } from './itemChipParser';
import { googleSearchService } from '../../services/search/GoogleSearchService';
import { braveSearchService } from '../../services/search/BraveSearchService';
import { inferCategory, wardrobeItemCategory } from './categoryInference';

/**
 * Normalize a string for comparison: lowercase, collapse whitespace, trim.
 */
function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Choose the search result whose title best overlaps the item description.
 * Results without images are ignored. Exported for testing.
 */
export function pickBestSearchResult<T extends { title: string; image?: string | null }>(
  description: string,
  results: T[]
): T | null {
  const queryWords = new Set(
    normalize(description).split(' ').filter(w => w.length > 2)
  );
  let best: T | null = null;
  let bestScore = -1;
  for (const r of results) {
    if (!r.image) continue;
    const score = normalize(r.title).split(' ').filter(w => queryWords.has(w)).length;
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Find the best wardrobe match for a given item name and optional brand.
 * Strategy:
 *  1. Exact name match (case-insensitive)
 *  2. Wardrobe name contains the tag name (or vice versa)
 *  3. Brand match as tiebreaker when multiple items match
 */
function findBestMatch(
  itemName: string,
  brand: string | undefined,
  wardrobeItems: SavedWardrobeItem[]
): SavedWardrobeItem | null {
  const needle = normalize(itemName);
  if (!needle) return null;

  const tagCategory = inferCategory(itemName);

  // Score each wardrobe item
  const scored = wardrobeItems
    .map(wi => {
      const haystack = normalize(wi.name);

      // Category gate: a jacket tag must never match boots, however many
      // color/material words they share. 'outfit_set' rows are whole looks,
      // not a single garment category — infer from the name instead.
      const wiCategory = wardrobeItemCategory(wi);
      if (tagCategory && wiCategory && tagCategory !== wiCategory) {
        return { item: wi, score: 0 };
      }

      let score = 0;

      // Exact match
      if (haystack === needle) {
        score = 100;
      }
      // Wardrobe name contains the tag name
      else if (haystack.includes(needle)) {
        score = 80;
      }
      // Tag name contains the wardrobe name (tag is more specific)
      else if (needle.includes(haystack)) {
        score = 60;
      }
      // Word overlap: count shared words
      else {
        const needleWords = new Set(needle.split(' '));
        const haystackWords = haystack.split(' ');
        const overlap = haystackWords.filter(w => needleWords.has(w) && w.length > 2).length;
        if (overlap >= 2) {
          score = 20 + overlap * 5;
        }
      }

      // Metadata boosting: use AI-analyzed attributes to improve partial matches
      const categorization = wi.style_attributes?.categorization;
      if (categorization && score > 0 && score < 80) {
        const primaryColor = categorization.colors?.primary?.toLowerCase();
        if (primaryColor && needle.includes(primaryColor)) score += 15;
        const category = categorization.categoryType?.toLowerCase();
        if (category && needle.includes(category)) score += 10;
        const materials = categorization.materials as string[] | undefined;
        if (materials?.some((m: string) => needle.includes(m.toLowerCase()))) score += 8;
      }

      // Brand tiebreaker: boost score if brands match
      if (score > 0 && brand) {
        const normalizedBrand = normalize(brand);
        const wiBrand = normalize(wi.brand || '');
        if (wiBrand && (wiBrand.includes(normalizedBrand) || normalizedBrand.includes(wiBrand))) {
          score += 10;
        }
      }

      return { item: wi, score };
    })
    .filter(s => s.score > 0);

  if (scored.length === 0) return null;

  // Return highest scoring match
  scored.sort((a, b) => b.score - a.score);
  return scored[0].item;
}

/**
 * Enrich an array of OutfitItems by matching wardrobe items against
 * the user's saved wardrobe data. Only enriches items with source === 'wardrobe'.
 * Suggestion items are returned unchanged.
 */
export function enrichOutfitItems(
  items: OutfitItem[],
  wardrobeItems: SavedWardrobeItem[]
): OutfitItem[] {
  if (wardrobeItems.length === 0) return items;

  return items.map(item => {
    if (item.source !== 'wardrobe') return item;

    // Parse "Item Name | Brand" format from the tag
    const pipeIndex = item.name.indexOf('|');
    const rawName = pipeIndex >= 0 ? item.name.slice(0, pipeIndex).trim() : item.name.trim();
    const rawBrand = pipeIndex >= 0 ? item.name.slice(pipeIndex + 1).trim() : undefined;

    const match = findBestMatch(rawName, rawBrand, wardrobeItems);
    if (!match) {
      // Gem claimed a wardrobe item that doesn't exist (or isn't visible) —
      // downgrade to a suggestion so the UI offers Find/Shop instead of a
      // broken placeholder pretending to be owned.
      return { ...item, name: rawName, brand: rawBrand, source: 'suggestion' as const };
    }

    return {
      ...item,
      name: rawName, // clean name without brand suffix
      image: match.flat_lay_url || match.image_url || undefined,
      brand: match.brand || rawBrand,
      price: match.price,
      wardrobeItemId: match.id,
      // Preserve the wardrobe's stored/vision-backed category. Branded names
      // such as "Air Jordan 4 Retro Travis Scott Cactus Jack" contain no
      // generic shoe keyword, so name-only fallback inference cannot recover
      // the footwear slot even though the matched wardrobe record can.
      category: wardrobeItemCategory(match) || item.category || inferCategory(rawName),
    };
  });
}

/**
 * Repairs legacy/restored outfit snapshots that already have a wardrobe item
 * id but were persisted before enrichment copied the wardrobe category.
 */
export function hydrateOutfitItemCategories(
  items: OutfitItem[],
  wardrobeItems: SavedWardrobeItem[],
): OutfitItem[] {
  const wardrobeById = new Map(wardrobeItems.map(item => [item.id, item]));

  return items.map(item => {
    if (item.category) return item;
    const wardrobeItem = item.wardrobeItemId
      ? wardrobeById.get(item.wardrobeItemId)
      : undefined;
    const category = wardrobeItem
      ? wardrobeItemCategory(wardrobeItem)
      : inferCategory(item.name);

    return category ? { ...item, category } : item;
  });
}

/**
 * Build a PlannedOutfit from parsed item chips.
 * Converts ItemChip[] into OutfitItem[] structure.
 */
export function buildOutfitFromChips(chips: ItemChip[], outfitName?: string): PlannedOutfit {
  const items: OutfitItem[] = chips.map((chip, i) => ({
    id: `chip-${i}-${Date.now()}`,
    name: chip.name,
    source: chip.source === 'wardrobe' ? 'wardrobe' as const : 'suggestion' as const,
  }));

  return {
    name: outfitName || 'Suggested Outfit',
    items,
    createdAt: Date.now(),
  };
}

/**
 * Enrich suggestion items with product images from web search.
 * Fetches the first image result for each suggestion item in parallel.
 */
export async function enrichSuggestionItemsFromWeb(
  items: OutfitItem[],
  maxItems: number = Infinity
): Promise<OutfitItem[]> {
  const enriched = [...items];

  // Find suggestion items that need images
  const suggestionIndices = items
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => item.source === 'suggestion' && !item.image)
    .slice(0, maxItems);

  if (suggestionIndices.length === 0) return enriched;

  // Fetch images in parallel (one search per item)
  const searchPromises = suggestionIndices.map(async ({ item, i }) => {
    try {
      let results = await googleSearchService.searchFashionItems(item.name, { limit: 5 });
      if (!results.length) {
        results = await braveSearchService.searchFashionItems(item.name, { limit: 5 });
      }
      const best = pickBestSearchResult(item.name, results);
      if (best) {
        enriched[i] = {
          ...enriched[i],
          image: best.image || undefined,
          brand: best.brand || enriched[i].brand,
          price: best.price ? parseFloat(best.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
          url: best.url,
        };
      }
    } catch (err) {
      console.warn(`⚠️ Failed to fetch image for "${item.name}":`, err);
    }
  });

  await Promise.all(searchPromises);
  return enriched;
}

/**
 * Apply web-enrichment results onto the CURRENT outfits record without
 * reverting concurrent user edits: only imageless suggestion items still
 * present (matched by name) receive image/brand/price/url from the
 * enriched snapshot; everything else is left untouched.
 */
export function mergeEnrichedOutfits(
  current: Record<string, PlannedOutfit>,
  enriched: Record<string, PlannedOutfit>
): Record<string, PlannedOutfit> {
  const result: Record<string, PlannedOutfit> = { ...current };
  for (const dateKey of Object.keys(enriched)) {
    const cur = result[dateKey];
    if (!cur) continue;
    const enrichedItems = enriched[dateKey].items;
    let changed = false;
    const items = cur.items.map(item => {
      if (item.image || item.source !== 'suggestion') return item;
      const match = enrichedItems.find(e => e.name === item.name && e.image);
      if (!match) return item;
      changed = true;
      return { ...item, image: match.image, brand: match.brand ?? item.brand, price: match.price, url: match.url };
    });
    if (changed) result[dateKey] = { ...cur, items };
  }
  return result;
}

/**
 * Enrich the suggestion items of an entire weekly plan with web images,
 * capped at maxSearches total to protect search quota. Returns a new
 * outfits record; callers update message state with it.
 */
export async function enrichWeeklyPlanSuggestions(
  outfits: Record<string, PlannedOutfit>,
  maxSearches = 35,   // global ceiling — covers ~7 days of full outfits
  perDay = 5          // each day gets a full outfit's worth of image lookups
): Promise<Record<string, PlannedOutfit>> {
  const result: Record<string, PlannedOutfit> = { ...outfits };
  let budget = maxSearches;

  for (const dateKey of Object.keys(result).sort()) {
    if (budget <= 0) break;
    const outfit = result[dateKey];
    const pending = outfit.items.filter(i => i.source === 'suggestion' && !i.image).length;
    if (pending === 0) continue;

    // Per-day cap keeps every day pictured; global budget still bounds the
    // total so a long plan can't exhaust the search quota.
    const slice = Math.min(pending, perDay, budget);
    budget -= slice;
    const enrichedItems = await enrichSuggestionItemsFromWeb(outfit.items, slice);
    result[dateKey] = { ...outfit, items: enrichedItems };
  }

  return result;
}
