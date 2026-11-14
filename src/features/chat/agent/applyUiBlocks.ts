/**
 * Maps agent UI blocks onto the chat message fields the existing cards render,
 * and records what was shown in `modelContext` for later turns. Pure.
 */
import { validateOutfit } from '../outfitValidator';
import type { ChatMessage } from '../types';
import { describeUiBlock } from './modelContext';
import type { UiBlock } from './types';

const MAX_FOLLOW_UPS = 3;

/** Keeps the last block of each kind, in the order those last blocks appeared. */
function lastOfEachKind(blocks: UiBlock[]): UiBlock[] {
  return blocks.filter((block, index) => !blocks.slice(index + 1).some(later => later.kind === block.kind));
}

export function applyUiBlocks(message: ChatMessage, blocks: UiBlock[]): ChatMessage {
  if (!blocks.length) return message;
  blocks = lastOfEachKind(blocks);
  const next: ChatMessage = { ...message };
  let choice: string[] | null = null;
  const followUps: string[] = [];

  for (const block of blocks) {
    switch (block.kind) {
      case 'outfit': {
        const { missingSlots, clashWarning, duplicateSlots } = validateOutfit(block.outfit.items);
        next.outfitData = {
          ...block.outfit,
          ...(missingSlots.length ? { missingSlots } : {}),
          ...(clashWarning ? { clashWarning } : {}),
          ...(duplicateSlots.length ? { duplicateSlots } : {}),
        };
        next.expectedResponseKind = 'outfit';
        break;
      }
      case 'products':
        next.searchResults = block.results;
        next.currentSearchTerm = block.query;
        next.resultPresentation = 'visual_grid';
        next.expectedResponseKind = 'search';
        break;
      case 'choice':
        choice = block.options;
        break;
      case 'week_plan_intake':
        break;
    }
    if ('followUps' in block && block.followUps) {
      for (const f of block.followUps) if (!followUps.includes(f)) followUps.push(f);
    }
  }

  const prompts = choice ?? followUps.slice(0, MAX_FOLLOW_UPS);
  if (prompts.length) next.quickPrompts = prompts;
  next.modelContext = blocks.map(describeUiBlock).join('\n');
  return next;
}
