// Collapsed-message limits. A message is truncated when it has more than
// MAX_LINES line breaks OR is long enough to wrap past roughly that many lines.
const MAX_LINES = 3;
const CHARS_PER_LINE = 42; // approx chat-bubble wrap width
const MAX_CHARS = MAX_LINES * CHARS_PER_LINE;

/** Whether a collapsed message should show a "Show more" toggle. */
export function shouldTruncateMessage(text: string, isExpanded: boolean): boolean {
  if (isExpanded) return false;
  const lines = text.split('\n');
  if (lines.length > MAX_LINES) return true;
  return text.length > MAX_CHARS;
}

/** The collapsed preview text (line- and length-capped, with an ellipsis). */
export function truncateMessage(text: string): string {
  const lines = text.split('\n');
  if (lines.length > MAX_LINES) {
    return `${lines.slice(0, MAX_LINES).join('\n')}…`;
  }
  if (text.length > MAX_CHARS) {
    return `${text.slice(0, MAX_CHARS).trimEnd()}…`;
  }
  return text;
}
