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
}

export function validateOutfit(items: OutfitItem[]): OutfitValidation {
  const categories = new Set(
    items.map(item => inferCategory(item.name)).filter(Boolean)
  );

  const missingSlots: string[] = [];
  if (!categories.has('dresses')) {
    if (!categories.has('tops')) missingSlots.push('top');
    if (!categories.has('bottoms')) missingSlots.push('bottoms');
  }
  if (!categories.has('footwear')) missingSlots.push('shoes');

  return {
    missingSlots,
    clashWarning: findOutfitColorClash(items.map(i => i.name)),
  };
}
