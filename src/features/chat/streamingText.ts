import { stripItemTags } from './itemChipParser';

// A partial item tag at the very end of a still-streaming string, e.g.
// "[", "[w", "[w:Black Mini Dre" before the closing "]" has arrived.
const TRAILING_PARTIAL_TAG = /\s*\[[ws]?:?[^\]]*$/;

/**
 * Prepares mid-stream assistant text for display.
 * Complete [w:...]/[s:...] tags become their plain names; an incomplete tag
 * at the tail (closing "]" not yet streamed) is hidden so the raw bracket
 * syntax never flashes in the bubble. The finalized message is re-rendered
 * with real chips once streaming completes.
 */
export function sanitizeStreamingText(accumulated: string): string {
  if (!accumulated) return accumulated;
  const withoutPartial = accumulated.replace(TRAILING_PARTIAL_TAG, '');
  return stripItemTags(withoutPartial).trimEnd();
}
