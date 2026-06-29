/**
 * Wardrobe Relationship Graph
 * Computes item pairings, versatility scores, category balance, and gap analysis
 * from planner history. Stored in AsyncStorage, refreshed on wardrobe changes.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlannedDay } from '../features/planner/types';
import { RichWardrobeItem } from './wardrobeContextService';

const GRAPH_CACHE_KEY = 'wardrobe_graph_cache';
const GRAPH_TTL = 30 * 60 * 1000; // 30 minutes

export interface WardrobeGraph {
  /** Items that have been planned together, sorted by frequency */
  itemPairings: Array<{ items: [string, string]; count: number }>;
  /** How many unique outfits each item appears in */
  versatilityScores: Record<string, number>;
  /** Category balance ratios */
  categoryBalance: {
    categories: Record<string, number>;
    topsToBottomsRatio: number | null;
    neutralToStatementRatio: number | null;
  };
  /** Actionable gap analysis text */
  gapAnalysis: string[];
}

interface GraphCache {
  graph: WardrobeGraph;
  computedAt: number;
  signature: string;
}

const NEUTRALS = new Set([
  'black', 'white', 'gray', 'grey', 'charcoal', 'ivory', 'cream',
  'beige', 'tan', 'khaki', 'taupe', 'camel', 'brown', 'navy',
  'nude', 'oatmeal', 'sand', 'bone', 'stone', 'slate',
]);

const hashString = (value: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
};

export function buildWardrobeGraphCacheSignature(
  plannerDays: Record<string, PlannedDay>,
  items: RichWardrobeItem[]
): string {
  const wardrobe = items
    .map(item => [
      item.name.toLowerCase(),
      item.brand?.toLowerCase() ?? '',
      item.category,
      item.metadata?.colors?.primary?.toLowerCase() ?? '',
      item.metadata?.colors?.secondary?.toLowerCase() ?? ''
    ].join('|'))
    .sort();

  const planner = Object.entries(plannerDays)
    .map(([dateKey, day]) => [
      dateKey,
      ...(day.outfit?.items ?? [])
        .map(item => `${item.source}:${item.wardrobeItemId ?? ''}:${item.name.toLowerCase()}`)
        .sort()
    ].join('|'))
    .sort();

  return hashString(JSON.stringify({ wardrobe, planner }));
}

/**
 * Compute the wardrobe relationship graph from planner history and wardrobe items.
 */
export function computeWardrobeGraph(
  plannerDays: Record<string, PlannedDay>,
  items: RichWardrobeItem[]
): WardrobeGraph {
  // ─── Item Pairings ───
  const pairingCounts: Record<string, number> = {};
  const outfitAppearances: Record<string, Set<string>> = {};

  for (const [dateKey, day] of Object.entries(plannerDays)) {
    if (!day.outfit?.items.length) continue;

    const wardrobeNames = day.outfit.items
      .filter(i => i.source === 'wardrobe')
      .map(i => i.name.toLowerCase());

    // Track outfit appearances for versatility
    for (const name of wardrobeNames) {
      if (!outfitAppearances[name]) outfitAppearances[name] = new Set();
      outfitAppearances[name].add(dateKey);
    }

    // Track pairings
    for (let i = 0; i < wardrobeNames.length; i++) {
      for (let j = i + 1; j < wardrobeNames.length; j++) {
        const key = [wardrobeNames[i], wardrobeNames[j]].sort().join('|||');
        pairingCounts[key] = (pairingCounts[key] || 0) + 1;
      }
    }
  }

  const itemPairings = Object.entries(pairingCounts)
    .map(([key, count]) => ({
      items: key.split('|||') as [string, string],
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // ─── Versatility Scores ───
  const versatilityScores: Record<string, number> = {};
  for (const [name, dates] of Object.entries(outfitAppearances)) {
    versatilityScores[name] = dates.size;
  }

  // ─── Category Balance ───
  const categories: Record<string, number> = {};
  let neutralCount = 0;
  let statementCount = 0;

  for (const item of items) {
    categories[item.category] = (categories[item.category] || 0) + 1;
    const primary = item.metadata?.colors?.primary?.toLowerCase();
    if (primary) {
      if (NEUTRALS.has(primary)) neutralCount++;
      else statementCount++;
    }
  }

  const topsCount = categories['tops'] || 0;
  const bottomsCount = categories['bottoms'] || 0;

  const categoryBalance = {
    categories,
    topsToBottomsRatio: bottomsCount > 0 ? Math.round((topsCount / bottomsCount) * 10) / 10 : null,
    neutralToStatementRatio: statementCount > 0 ? Math.round((neutralCount / statementCount) * 10) / 10 : null,
  };

  // ─── Gap Analysis ───
  const gapAnalysis: string[] = [];

  if (topsCount > 0 && bottomsCount > 0 && topsCount / bottomsCount > 3) {
    gapAnalysis.push(`You have ${topsCount} tops but only ${bottomsCount} bottom${bottomsCount !== 1 ? 's' : ''}. Consider adding versatile bottoms.`);
  }
  if (bottomsCount > 0 && topsCount > 0 && bottomsCount / topsCount > 3) {
    gapAnalysis.push(`You have ${bottomsCount} bottoms but only ${topsCount} top${topsCount !== 1 ? 's' : ''}. Consider adding versatile tops.`);
  }
  if (neutralCount > 0 && statementCount === 0) {
    gapAnalysis.push('Your wardrobe is all neutrals. Adding a statement color piece would create more outfit variety.');
  }
  if (statementCount > 4 && neutralCount < 2) {
    gapAnalysis.push('You have many statement pieces but few neutrals. Adding neutral basics would improve outfit versatility.');
  }
  if (!categories['outerwear'] && items.length >= 5) {
    gapAnalysis.push('No outerwear detected. A versatile jacket or blazer would expand your layering options.');
  }
  if (!categories['footwear'] && items.length >= 5) {
    gapAnalysis.push('No footwear saved. Adding shoes helps complete outfit planning.');
  }

  // Versatility insights
  const allScores = Object.values(versatilityScores);
  if (allScores.length >= 3) {
    const workhorses = Object.entries(versatilityScores)
      .filter(([, score]) => score >= 3)
      .map(([name]) => name);
    if (workhorses.length > 0) {
      gapAnalysis.push(`Wardrobe workhorses (appear in 3+ outfits): ${workhorses.slice(0, 3).join(', ')}`);
    }
  }

  return { itemPairings, versatilityScores, categoryBalance, gapAnalysis };
}

/**
 * Get wardrobe graph, using cache if available.
 */
export async function getWardrobeGraph(
  plannerDays: Record<string, PlannedDay>,
  items: RichWardrobeItem[]
): Promise<WardrobeGraph> {
  const signature = buildWardrobeGraphCacheSignature(plannerDays, items);

  // Try cache first
  try {
    const raw = await AsyncStorage.getItem(GRAPH_CACHE_KEY);
    if (raw) {
      const cache: GraphCache = JSON.parse(raw);
      if (cache.signature === signature && Date.now() - cache.computedAt < GRAPH_TTL) {
        return cache.graph;
      }
    }
  } catch { /* proceed to compute */ }

  const graph = computeWardrobeGraph(plannerDays, items);

  // Cache the result
  try {
    await AsyncStorage.setItem(GRAPH_CACHE_KEY, JSON.stringify({
      graph,
      computedAt: Date.now(),
      signature,
    }));
  } catch { /* non-critical */ }

  return graph;
}

/** Invalidate the cached graph (call when wardrobe changes) */
export async function invalidateWardrobeGraph(): Promise<void> {
  try {
    await AsyncStorage.removeItem(GRAPH_CACHE_KEY);
  } catch { /* non-critical */ }
}

/**
 * Format gap analysis into a concise string for prompt injection.
 */
export function formatGapAnalysis(graph: WardrobeGraph): string | null {
  if (graph.gapAnalysis.length === 0) return null;
  return `[Wardrobe Insights]\n${graph.gapAnalysis.join('\n')}`;
}
