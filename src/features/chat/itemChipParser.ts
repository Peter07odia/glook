/**
 * Item Chip Parser
 * Parses Emma's [w:...] and [s:...] tagged items into structured segments
 * for rendering as tappable chips in the chat UI.
 */

export type ChipSource = 'wardrobe' | 'suggestion';

export interface ItemChip {
  /** Display name of the item */
  name: string;
  /** Whether this is a wardrobe item or a search suggestion */
  source: ChipSource;
  /** Original raw tag text */
  raw: string;
}

export type MessageSegment =
  | { type: 'text'; content: string }
  | { type: 'chip'; chip: ItemChip };

/**
 * Regex to match [w:Item Name] and [s:Item Description] tags
 * Captures: group 1 = w or s, group 2 = item text
 */
const ITEM_TAG_REGEX = /\[(w|s):([^\]]+)\]/g;

/**
 * Parse a message string into an array of text and chip segments.
 * Plain text between tags becomes text segments; tags become chip segments.
 */
export function parseItemChips(text: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  // Reset regex state
  ITEM_TAG_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = ITEM_TAG_REGEX.exec(text)) !== null) {
    // Add preceding text if any
    if (match.index > lastIndex) {
      const preceding = text.slice(lastIndex, match.index);
      if (preceding) {
        segments.push({ type: 'text', content: preceding });
      }
    }

    const tagType = match[1] as 'w' | 's';
    const itemName = match[2].trim();

    segments.push({
      type: 'chip',
      chip: {
        name: itemName,
        source: tagType === 'w' ? 'wardrobe' : 'suggestion',
        raw: match[0]
      }
    });

    lastIndex = match.index + match[0].length;
  }

  // Add remaining text after last tag
  if (lastIndex < text.length) {
    segments.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return segments;
}

/**
 * Check if a message contains any item tags
 */
export function hasItemChips(text: string): boolean {
  ITEM_TAG_REGEX.lastIndex = 0;
  return ITEM_TAG_REGEX.test(text);
}

/**
 * Extract all item chips from a message (without text segments)
 */
export function extractAllChips(text: string): ItemChip[] {
  const segments = parseItemChips(text);
  return segments
    .filter((s): s is { type: 'chip'; chip: ItemChip } => s.type === 'chip')
    .map(s => s.chip);
}

/**
 * Strip all item tags from text, leaving just the item names
 * Useful for plain-text display or session persistence
 */
export function stripItemTags(text: string): string {
  ITEM_TAG_REGEX.lastIndex = 0;
  return text.replace(ITEM_TAG_REGEX, '$2');
}
