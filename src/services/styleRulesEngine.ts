/**
 * Style Rules Engine
 * Pre-AI intelligence layer that provides structured styling constraints.
 * All computations are client-side — no API calls.
 */

import { RichWardrobeItem } from './wardrobeContextService';
import { PlannedDay } from '../features/planner/types';

// ─── Color Wheel ─────────────────────────────────────────────────────────────

/** 12-position color wheel families for harmony analysis */
const COLOR_WHEEL: Record<string, number> = {
  red: 0, 'wine': 0, 'burgundy': 0, 'maroon': 0, 'crimson': 0,
  'red-orange': 1, 'coral': 1, 'rust': 1, 'terracotta': 1,
  orange: 2, 'burnt orange': 2, 'amber': 2,
  'yellow-orange': 3, 'gold': 3, 'mustard': 3,
  yellow: 4, 'lemon': 4,
  'yellow-green': 5, 'lime': 5, 'chartreuse': 5,
  green: 6, 'olive': 6, 'emerald': 6, 'forest': 6, 'sage': 6, 'hunter': 6, 'moss': 6,
  'blue-green': 7, 'teal': 7, 'turquoise': 7, 'aqua': 7, 'mint': 7,
  blue: 8, 'cobalt': 8, 'royal blue': 8, 'sky blue': 8, 'denim': 8,
  'blue-violet': 9, 'indigo': 9, 'periwinkle': 9,
  purple: 10, 'violet': 10, 'plum': 10, 'lavender': 10, 'mauve': 10, 'eggplant': 10,
  'red-violet': 11, 'magenta': 11, 'fuchsia': 11, 'berry': 11, 'pink': 11, 'rose': 11, 'blush': 11,
};

/** Neutrals don't participate in color wheel analysis */
const NEUTRALS = new Set([
  'black', 'white', 'gray', 'grey', 'charcoal', 'ivory', 'cream',
  'beige', 'tan', 'khaki', 'taupe', 'camel', 'brown', 'chocolate',
  'espresso', 'coffee', 'nude', 'oatmeal', 'sand', 'navy',
  'off-white', 'bone', 'stone', 'slate', 'silver',
]);

function getColorPosition(colorName: string): number | null {
  const lower = colorName.toLowerCase().trim();
  if (NEUTRALS.has(lower)) return null;
  if (COLOR_WHEEL[lower] !== undefined) return COLOR_WHEEL[lower];
  // Fuzzy match: check if the color contains a known wheel color
  for (const [key, pos] of Object.entries(COLOR_WHEEL)) {
    if (lower.includes(key) || key.includes(lower)) return pos;
  }
  return null;
}

/** Color words from longest to shortest so "burnt orange" beats "orange". */
const COLOR_WORDS = Object.keys(COLOR_WHEEL).sort((a, b) => b.length - a.length);

/**
 * Detect competing warm tones among item names (the same rule used for
 * wardrobe-wide analysis, applied to a single outfit). Returns a
 * human-readable pair like "red + mustard", or null.
 */
export function findOutfitColorClash(itemNames: string[]): string | null {
  const found: Array<{ color: string; pos: number }> = [];
  for (const name of itemNames) {
    // Word-boundary match: "tailored" must NOT match "red".
    const colorWord = COLOR_WORDS.find(c => new RegExp(`\\b${c}\\b`, 'i').test(name));
    if (colorWord === undefined) continue;
    found.push({ color: colorWord, pos: COLOR_WHEEL[colorWord] });
  }
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const distance = Math.min(
        Math.abs(found[i].pos - found[j].pos),
        12 - Math.abs(found[i].pos - found[j].pos)
      );
      const bothWarm = found[i].pos <= 4 && found[j].pos <= 4;
      if (bothWarm && distance >= 3 && distance <= 4) {
        return `${found[i].color} + ${found[j].color}`;
      }
    }
  }
  return null;
}

interface ColorHarmonyResult {
  complementaryPairs: string[];
  analogousGroups: string[];
  clashWarnings: string[];
}

/**
 * Analyze color harmony across wardrobe items.
 * Identifies complementary pairs (opposite on wheel), analogous groups (adjacent),
 * and potential clashes (competing warm primaries without neutral bridge).
 */
export function analyzeColorHarmony(items: RichWardrobeItem[]): ColorHarmonyResult {
  const colorItems: Array<{ color: string; position: number; itemName: string }> = [];

  for (const item of items) {
    const primary = item.metadata?.colors?.primary;
    if (!primary) continue;
    const pos = getColorPosition(primary);
    if (pos !== null) {
      colorItems.push({ color: primary, position: pos, itemName: item.name });
    }
  }

  const complementaryPairs: string[] = [];
  const analogousGroups: string[] = [];
  const clashWarnings: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < colorItems.length; i++) {
    for (let j = i + 1; j < colorItems.length; j++) {
      const a = colorItems[i];
      const b = colorItems[j];
      const distance = Math.min(
        Math.abs(a.position - b.position),
        12 - Math.abs(a.position - b.position)
      );
      const pairKey = [a.color, b.color].sort().join('+');

      if (seen.has(pairKey)) continue;
      seen.add(pairKey);

      if (distance === 6) {
        complementaryPairs.push(`${a.color}+${b.color}`);
      } else if (distance <= 2) {
        analogousGroups.push(`${a.color}+${b.color}`);
      } else if (distance >= 3 && distance <= 4) {
        // Check if both are warm primaries (red, orange, yellow zone: 0-4)
        const bothWarm = a.position <= 4 && b.position <= 4;
        if (bothWarm) {
          clashWarnings.push(`${a.color}+${b.color} (competing warm tones)`);
        }
      }
    }
  }

  return {
    complementaryPairs: complementaryPairs.slice(0, 5),
    analogousGroups: analogousGroups.slice(0, 5),
    clashWarnings: clashWarnings.slice(0, 3),
  };
}

// ─── Wear Frequency Bias ─────────────────────────────────────────────────────

interface FrequencyBias {
  prioritizeUnworn: string[];
  recentlyOverused: string[];
}

/**
 * Analyze planner history to find overused/unworn items.
 * Returns freshness scores based on appearance count weighted by recency.
 */
export function getWearFrequencyBias(
  plannerDays: Record<string, PlannedDay>,
  wardrobeItemNames: string[]
): FrequencyBias {
  const appearances: Record<string, number> = {};
  const recencyWeight: Record<string, number> = {};
  const now = Date.now();

  for (const [dateKey, day] of Object.entries(plannerDays)) {
    if (!day.outfit?.items.length) continue;
    const dayTime = new Date(dateKey + 'T12:00:00').getTime();
    const ageInDays = Math.max(1, (now - dayTime) / (1000 * 60 * 60 * 24));
    const weight = 1 / Math.sqrt(ageInDays); // Recent appearances weigh more

    for (const item of day.outfit.items) {
      if (item.source !== 'wardrobe') continue;
      const name = item.name.toLowerCase();
      appearances[name] = (appearances[name] || 0) + 1;
      recencyWeight[name] = Math.max(recencyWeight[name] || 0, weight);
    }
  }

  // Score = appearances * recencyWeight (higher = more overused)
  const scores: Array<{ name: string; score: number }> = [];
  for (const [name, count] of Object.entries(appearances)) {
    scores.push({ name, score: count * (recencyWeight[name] || 1) });
  }
  scores.sort((a, b) => b.score - a.score);

  const overused = scores.filter(s => s.score > 2).slice(0, 5).map(s => s.name);
  const wornNames = new Set(Object.keys(appearances));
  const unworn = wardrobeItemNames
    .filter(n => !wornNames.has(n.toLowerCase()))
    .slice(0, 5);

  return { prioritizeUnworn: unworn, recentlyOverused: overused };
}

// ─── Outfit Formulas ─────────────────────────────────────────────────────────

/**
 * Generate outfit formula templates based on wardrobe composition.
 */
export function generateOutfitFormulas(items: RichWardrobeItem[]): string[] {
  const formulas: string[] = [];
  const categoryCounts: Record<string, number> = {};
  let neutralCount = 0;
  let statementCount = 0;

  for (const item of items) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
    const primary = item.metadata?.colors?.primary?.toLowerCase();
    if (primary && NEUTRALS.has(primary)) {
      neutralCount++;
    } else if (primary) {
      statementCount++;
    }
  }

  // Generate formulas based on wardrobe composition
  if (statementCount > 0 && neutralCount >= 2) {
    formulas.push('1 statement piece + 2 neutrals + texture contrast');
  }
  if ((categoryCounts['outerwear'] || 0) >= 1) {
    formulas.push('Layering: base + mid-layer + outerwear in tonal gradient');
  }
  if ((categoryCounts['accessories'] || 0) >= 2) {
    formulas.push('Minimal outfit + 2 accessories for visual interest');
  }
  if (neutralCount >= 4) {
    formulas.push('All-neutral with texture variety (knit + woven + leather)');
  }
  if (statementCount >= 3) {
    formulas.push('Color-blocked: 2 complementary colors + 1 neutral anchor');
  }

  return formulas.slice(0, 3);
}

// ─── Main Constraint Builder ─────────────────────────────────────────────────

export interface StylingConstraints {
  text: string;
  colorHarmony: ColorHarmonyResult;
  frequencyBias: FrequencyBias;
  formulas: string[];
}

/**
 * Build all styling constraints into a concise text block for prompt injection.
 * Target: ~200 tokens.
 */
export function buildStylingConstraints(
  items: RichWardrobeItem[],
  plannerDays: Record<string, PlannedDay>,
  weatherContext?: string | null
): StylingConstraints {
  const colorHarmony = analyzeColorHarmony(items);
  const wardrobeNames = items.filter(i => i.category !== 'uncategorized').map(i => i.name);
  const frequencyBias = getWearFrequencyBias(plannerDays, wardrobeNames);
  const formulas = generateOutfitFormulas(items);

  const parts: string[] = ['[Styling Constraints]'];

  // Color harmony
  if (colorHarmony.complementaryPairs.length) {
    parts.push(`Complementary pairs: ${colorHarmony.complementaryPairs.join(', ')}`);
  }
  if (colorHarmony.clashWarnings.length) {
    parts.push(`Avoid pairing: ${colorHarmony.clashWarnings.join(', ')}`);
  }

  // Frequency bias
  if (frequencyBias.prioritizeUnworn.length) {
    parts.push(`Prioritize unworn: ${frequencyBias.prioritizeUnworn.join(', ')}`);
  }
  if (frequencyBias.recentlyOverused.length) {
    parts.push(`Recently overused (vary): ${frequencyBias.recentlyOverused.join(', ')}`);
  }

  // Formulas
  if (formulas.length) {
    parts.push(`Outfit formulas: ${formulas.join('; ')}`);
  }

  return {
    text: parts.join('\n'),
    colorHarmony,
    frequencyBias,
    formulas,
  };
}
