/**
 * Weekly Plan Parser
 * Extracts day-by-day outfit data from Emma's weekly planning responses.
 * Parses [w:Item Name] and [s:Item Description] tags into structured outfit data.
 */

import { PlannedOutfit, OutfitItem } from '../planner/types';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_ABBREVS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Pattern matches day headers like "**Monday:**", "Tuesday -", "Mon:", etc. */
const DAY_HEADER_PATTERN = new RegExp(
  `(?:^|\\n)\\s*(?:\\*\\*)?\\s*(${DAY_NAMES.join('|')}|${DAY_ABBREVS.join('|')})\\s*(?:[-:–—]|\\*\\*)`,
  'gi'
);

/** Pattern matches item tags [w:Name] and [s:Name] */
const ITEM_TAG_PATTERN = /\[(w|s):([^\]]+)\]/g;

/** Pattern matches rationale lines: "Why it works: ..." */
const RATIONALE_PATTERN = /Why it works:\s*(.+?)(?:\n|$)/i;

/** Pattern matches occasion markers: "Occasions: work, dinner" */
const OCCASIONS_PATTERN = /Occasions?:\s*(.+?)(?:\n|$)/i;

/** Pattern matches transition items: "Transition: swap [w:...] for [s:...]" */
const TRANSITION_PATTERN = /Transition[s]?.*?:\s*(.+?)(?:\n|$)/i;

interface DayBlock {
  dayName: string;
  dayIndex: number; // 0=Monday, 6=Sunday
  content: string;
}

/**
 * Split Emma's response into day-by-day blocks
 */
function splitIntoDayBlocks(text: string): DayBlock[] {
  const blocks: DayBlock[] = [];
  const matches: Array<{ dayName: string; index: number }> = [];

  // Find all day headers
  let match: RegExpExecArray | null;
  const pattern = new RegExp(DAY_HEADER_PATTERN.source, 'gi');
  while ((match = pattern.exec(text)) !== null) {
    const rawDay = match[1].trim();
    matches.push({ dayName: rawDay, index: match.index });
  }

  if (matches.length === 0) return blocks;

  // Extract content between day headers
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const content = text.slice(start, end).trim();
    const dayName = matches[i].dayName;

    // Normalize day name to full name
    const normalizedIndex = DAY_NAMES.findIndex(d =>
      d.toLowerCase().startsWith(dayName.toLowerCase().slice(0, 3))
    );

    if (normalizedIndex >= 0) {
      blocks.push({
        dayName: DAY_NAMES[normalizedIndex],
        dayIndex: normalizedIndex,
        content
      });
    }
  }

  return blocks;
}

/**
 * Extract a weather note from a day block header/content.
 * Matches patterns like "72°F / 58°F Partly Cloudy" or "65°F Sunny"
 */
function extractWeatherNote(content: string): string | undefined {
  const match = content.match(/(\d+°?F?\s*\/\s*\d+°?F?\s+[\w][\w\s]*)/i)
    || content.match(/(\d+°?F?\s+(?:sunny|cloudy|rainy|windy|partly|overcast|clear|snow|storm|warm|cool|cold|hot)[\w\s]*)/i);
  return match ? match[1].trim() : undefined;
}

/**
 * Get a human-readable day name from a YYYY-MM-DD date key.
 */
export function getDayNameForDate(dateKey: string): string {
  const date = new Date(dateKey + 'T12:00:00');
  return date.toLocaleDateString(undefined, { weekday: 'long' });
}

/**
 * Extract styling rationale from a day block's content
 */
function extractRationale(content: string): string | undefined {
  const match = content.match(RATIONALE_PATTERN);
  return match ? match[1].trim() : undefined;
}

/**
 * Extract occasion markers from a day block's content
 */
function extractOccasions(content: string): string[] | undefined {
  const match = content.match(OCCASIONS_PATTERN);
  if (!match) return undefined;
  const occasions = match[1].split(/[,→&]/).map(s => s.trim().toLowerCase()).filter(Boolean);
  return occasions.length > 0 ? occasions : undefined;
}

/**
 * Extract transition items from a day block's content
 */
function extractTransitionItems(content: string): OutfitItem[] | undefined {
  const match = content.match(TRANSITION_PATTERN);
  if (!match) return undefined;

  const transitionText = match[1];
  const items: OutfitItem[] = [];
  let tagMatch: RegExpExecArray | null;
  const pattern = new RegExp(ITEM_TAG_PATTERN.source, 'g');

  while ((tagMatch = pattern.exec(transitionText)) !== null) {
    items.push({
      id: `tr-${tagMatch[1]}-${tagMatch[2]}-${Date.now()}-${items.length}`,
      name: tagMatch[2].trim(),
      source: tagMatch[1] === 'w' ? 'wardrobe' : 'suggestion'
    });
  }

  return items.length > 0 ? items : undefined;
}

/**
 * Extract outfit items from a day block's content
 */
function extractItems(content: string): OutfitItem[] {
  const items: OutfitItem[] = [];
  let tagMatch: RegExpExecArray | null;
  const pattern = new RegExp(ITEM_TAG_PATTERN.source, 'g');

  while ((tagMatch = pattern.exec(content)) !== null) {
    const type = tagMatch[1]; // 'w' or 's'
    const name = tagMatch[2].trim();

    items.push({
      id: `${type}-${name}-${Date.now()}-${items.length}`,
      name,
      source: type === 'w' ? 'wardrobe' : 'suggestion'
    });
  }

  return items;
}

/**
 * Generate a creative outfit name from items
 */
function generateOutfitName(dayName: string, items: OutfitItem[]): string {
  if (items.length === 0) return `${dayName} Outfit`;

  // Try to create a name from key items
  const topItem = items[0]?.name || '';
  const colorMatch = topItem.match(/\b(black|white|navy|blue|grey|gray|beige|cream|red|green|brown|pink|purple)\b/i);
  const styleMatch = topItem.match(/\b(casual|formal|smart|sporty|elegant|cozy|chic|classic|modern)\b/i);

  if (colorMatch && styleMatch) return `${styleMatch[1]} ${colorMatch[1]} ${dayName}`;
  if (styleMatch) return `${styleMatch[1]} ${dayName}`;
  if (colorMatch) return `${colorMatch[1]} ${dayName}`;

  return `${dayName} Look`;
}

/**
 * Get the dates for the upcoming week starting from today
 */
function getUpcomingWeekDates(): Record<number, string> {
  const dates: Record<number, string> = {};
  const today = new Date();
  const currentDayOfWeek = today.getDay(); // 0=Sunday

  for (let i = 0; i < 7; i++) {
    const date = new Date(today);
    // Calculate offset: Monday=0 maps to JS Sunday=0
    // Find next Monday, then add i days
    const daysUntilMonday = (1 - currentDayOfWeek + 7) % 7 || 7;
    // If today is within the current week and it's still early, use this week
    const offset = currentDayOfWeek === 0
      ? 1 + i // Sunday → start from tomorrow (Monday)
      : currentDayOfWeek === 1
        ? i // Monday → start from today
        : (8 - currentDayOfWeek + i); // Other days → start from next Monday

    date.setDate(today.getDate() + (i === 0 && currentDayOfWeek >= 1 && currentDayOfWeek <= 5
      ? 0 // For weekdays, start from today
      : offset > 7 ? offset : i));

    // Simpler approach: just map to the next 7 days starting from today
    const simpleDate = new Date(today);
    simpleDate.setDate(today.getDate() + i);

    const year = simpleDate.getFullYear();
    const month = String(simpleDate.getMonth() + 1).padStart(2, '0');
    const day = String(simpleDate.getDate()).padStart(2, '0');

    // Map dayIndex (0=Monday) to the i-th day from today
    dates[i] = `${year}-${month}-${day}`;
  }

  return dates;
}

export interface ParsedWeeklyPlan {
  outfits: Record<string, PlannedOutfit>; // dateKey → outfit
  dayCount: number;
  totalItems: number;
}

/**
 * Parse Emma's weekly planning response into structured outfit data
 * mapped to calendar dates.
 */
export function parseWeeklyPlan(responseText: string): ParsedWeeklyPlan | null {
  const dayBlocks = splitIntoDayBlocks(responseText);

  if (dayBlocks.length === 0) return null;

  const weekDates = getUpcomingWeekDates();
  const outfits: Record<string, PlannedOutfit> = {};
  let totalItems = 0;

  for (const block of dayBlocks) {
    const items = extractItems(block.content);
    if (items.length === 0) continue;

    const dateKey = weekDates[block.dayIndex];
    if (!dateKey) continue;

    totalItems += items.length;

    outfits[dateKey] = {
      name: generateOutfitName(block.dayName, items),
      items,
      weatherNote: extractWeatherNote(block.content),
      rationale: extractRationale(block.content),
      occasions: extractOccasions(block.content),
      transitionItems: extractTransitionItems(block.content),
      createdAt: Date.now()
    };
  }

  if (Object.keys(outfits).length === 0) return null;

  return {
    outfits,
    dayCount: Object.keys(outfits).length,
    totalItems
  };
}

/**
 * Check if a message looks like a weekly plan response
 */
export function isWeeklyPlanResponse(text: string): boolean {
  const dayBlocks = splitIntoDayBlocks(text);
  // Must have at least 3 days mentioned with item tags
  const daysWithItems = dayBlocks.filter(block => {
    const items = extractItems(block.content);
    return items.length > 0;
  });
  return daysWithItems.length >= 3;
}
