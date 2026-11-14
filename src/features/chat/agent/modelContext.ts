/**
 * Model-visible history. Each assistant message carries a `modelContext`
 * line describing the cards it showed, so later turns can resolve "the second
 * one" or "swap the shoes" against what the user actually saw. Pure.
 */
import type { Content } from '@google/genai';
import type { PlannedOutfit } from '../../planner/types';
import type { SearchResult } from '../../../services/search/GoogleSearchService';
import type { ChatMessage, WeeklyPlanData } from '../types';
import type { UiBlock } from './types';

const DEFAULT_MAX_MESSAGES = 30;
const DEFAULT_MAX_CHARS = 12000;
const PRODUCTS_DESCRIBED = 8;

function describeOutfit(outfit: PlannedOutfit): string {
  const items = outfit.items ?? [];
  // Only pieces known to be owned get an id; legacy items without a source are named only.
  const owned = items
    .filter(i => i.source !== 'suggestion')
    .map(i => {
      const category = i.category ? ` (${i.category})` : '';
      const isOwned = i.source === 'wardrobe' || !!i.wardrobeItemId;
      return isOwned ? `#${(i.wardrobeItemId ?? i.id).slice(0, 8)} ${i.name}${category}` : `${i.name}${category}`;
    });
  const suggested = items.filter(i => i.source === 'suggestion').map(i => i.name);
  const segments = [owned.join('; '), suggested.length ? `suggested to buy: ${suggested.join('; ')}` : '']
    .filter(Boolean);
  return `[Showed outfit "${outfit.name}": ${segments.join(' | ')}]`;
}

function describeProducts(query: string, results: SearchResult[]): string {
  const listed = results.slice(0, PRODUCTS_DESCRIBED).map((r, index) => {
    const meta = [r.brand, r.price].filter(Boolean).join(', ');
    return `${index + 1}. ${r.title}${meta ? ` (${meta})` : ''}`;
  });
  return `[Showed ${results.length} products for "${query}": ${listed.join('; ')}]`;
}

export function describeWeekPlan(plan: WeeklyPlanData): string {
  const days = Object.keys(plan.outfits ?? {})
    .sort()
    .map(date => {
      const outfit = plan.outfits[date];
      return `${date} ${outfit?.name ?? 'Outfit'}: ${(outfit?.items ?? []).map(i => i.name).join(', ')}`;
    });
  return `[Showed week plan: ${days.join('; ')}]`;
}

export function describeUiBlock(block: UiBlock): string {
  switch (block.kind) {
    case 'outfit':
      return describeOutfit(block.outfit);
    case 'products':
      return describeProducts(block.query, block.results);
    case 'choice':
      return `[Asked: ${block.question} Options: ${block.options.join(' / ')}]`;
    case 'week_plan_intake':
      return '[Opened the week planner]';
  }
}

/** Card descriptions for messages saved before modelContext existed. */
function legacyContext(message: ChatMessage): string {
  const lines: string[] = [];
  if (message.outfitData?.items?.length) lines.push(describeOutfit(message.outfitData));
  if (message.searchResults?.length) lines.push(describeProducts(message.currentSearchTerm ?? '', message.searchResults));
  if (message.weeklyPlanData?.outfits && Object.keys(message.weeklyPlanData.outfits).length) {
    lines.push(describeWeekPlan(message.weeklyPlanData));
  }
  return lines.join('\n');
}

function historyText(message: ChatMessage): string {
  const visible = (message.text ?? '').trim();
  const context = (message.isUser ? '' : message.modelContext?.trim() || legacyContext(message)).trim();
  return [visible, context].filter(Boolean).join('\n');
}

export function buildAgentHistory(
  messages: ChatMessage[],
  opts: { maxMessages?: number; maxChars?: number } = {},
): Content[] {
  const maxMessages = opts.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxChars = opts.maxChars ?? DEFAULT_MAX_CHARS;

  const entries = messages
    .filter(m => !m.isError)
    .map(m => ({ role: m.isUser ? 'user' : 'model', text: historyText(m) }))
    .filter(e => e.text !== '')
    .slice(-maxMessages);

  // Newest first, whole messages only, until the character budget is spent.
  const kept: typeof entries = [];
  let chars = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    chars += entries[i].text.length;
    if (chars > maxChars) break;
    kept.unshift(entries[i]);
  }

  const merged: Array<{ role: string; text: string }> = [];
  for (const entry of kept) {
    const last = merged[merged.length - 1];
    if (last && last.role === entry.role) last.text = `${last.text}\n\n${entry.text}`;
    else if (merged.length > 0 || entry.role === 'user') merged.push({ ...entry });
  }
  return merged.map(e => ({ role: e.role, parts: [{ text: e.text }] }));
}
