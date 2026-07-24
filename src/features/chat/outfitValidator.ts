/**
 * Deterministic post-AI outfit validation. The AI is advised by the rules
 * engine BEFORE generating; this is the strict check AFTER, so every card
 * the user sees is guaranteed head-to-toe wearable or visibly flagged.
 */

import { OutfitItem } from '../planner/types';
import { inferCategory } from './categoryInference';
import { findOutfitColorClash } from '../../services/styleRulesEngine';

export interface OutfitValidation {
  /** Human-readable missing slot names, e.g. ['bottoms', 'shoes'] */
  missingSlots: string[];
  /** e.g. "red + mustard" when two warm tones compete, else null */
  clashWarning: string | null;
  /** Over-filled slots, e.g. ['2 bottoms', '2 bags'] */
  duplicateSlots: string[];
}

const BAG_WORDS = /\b(bag|handbag|purse|tote|clutch)\b/i;

export function validateOutfit(items: OutfitItem[]): OutfitValidation {
  const inferred = items.map(item => item.category || inferCategory(item.name));
  const categories = new Set(inferred.filter(Boolean));

  const missingSlots: string[] = [];
  if (!categories.has('dresses') && !categories.has('outfit_set')) {
    if (!categories.has('tops')) missingSlots.push('top');
    if (!categories.has('bottoms')) missingSlots.push('bottoms');
  }
  if (!categories.has('footwear')) missingSlots.push('shoes');

  // Duplicates: an outfit needs one of each slot, not a pile. A second top is
  // allowed (layering); a second bottom/shoe/dress/bag never is.
  const count = (cat: string) => inferred.filter(c => c === cat).length;
  const bagCount = items.filter(i => BAG_WORDS.test(i.name)).length;
  const duplicateSlots: string[] = [];
  if (count('bottoms') > 1) duplicateSlots.push(`${count('bottoms')} bottoms`);
  if (count('dresses') > 1) duplicateSlots.push(`${count('dresses')} dresses`);
  if (count('outfit_set') > 1) duplicateSlots.push(`${count('outfit_set')} matching sets`);
  if (count('footwear') > 1) duplicateSlots.push(`${count('footwear')} pairs of shoes`);
  if (count('tops') > 2) duplicateSlots.push(`${count('tops')} tops`);
  if (bagCount > 1) duplicateSlots.push(`${bagCount} bags`);
  const hasCompleteCore = categories.has('dresses') || categories.has('outfit_set');
  if (hasCompleteCore && (categories.has('tops') || categories.has('bottoms'))) {
    duplicateSlots.push('conflicting core pieces');
  }
  if (categories.has('dresses') && categories.has('outfit_set')) {
    duplicateSlots.push('dress and matching set');
  }

  return {
    missingSlots,
    clashWarning: findOutfitColorClash(items.map(i => i.name)),
    duplicateSlots,
  };
}
