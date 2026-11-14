// Pure mirror of the chat metering rules implemented in SQL by
// increment_chat_usage_capped and increment_chat_tool_round
// (supabase/migrations/20261113120000_chat_usage_tool_rounds.sql).
// Keep the two in step: these functions are what the tests pin.

export interface UsageRow {
  messageCount: number;
  toolRoundCount: number;
}

export interface MeterResult {
  allowed: boolean;
  row: UsageRow;
  /** Messages: the would-be message count. Tool rounds: the new round count, or -1. */
  count: number;
}

export const DEFAULT_DAILY_MESSAGE_LIMIT = 300;
export const DEFAULT_TOOL_ROUND_RATIO = 3;

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Math.floor(Number(raw));
  return Number.isFinite(value) && value >= 1 ? value : fallback;
};

/** CHAT_TOOL_ROUND_RATIO; anything missing, non-numeric or below 1 means 3. */
export const parseToolRoundRatio = (raw: string | undefined) => positiveInt(raw, DEFAULT_TOOL_ROUND_RATIO);

/** CHAT_DAILY_MESSAGE_LIMIT; anything missing, non-numeric or below 1 means 300. */
export const parseDailyLimit = (raw: string | undefined) => positiveInt(raw, DEFAULT_DAILY_MESSAGE_LIMIT);

/** A typed message counts only while message_count < limit, so the count never passes the limit. */
export function allowMessage(row: UsageRow | null, limit: number): MeterResult {
  const current = row ?? { messageCount: 0, toolRoundCount: 0 };
  if (current.messageCount < limit) {
    const next = { ...current, messageCount: current.messageCount + 1 };
    return { allowed: true, row: next, count: next.messageCount };
  }
  return { allowed: false, row: current, count: current.messageCount + 1 };
}

/**
 * A tool round counts while tool_round_count < ratio x max(1, min(message_count, limit)).
 * No row (or zero messages, e.g. a conversation that crossed midnight) allows ratio x 1.
 */
export function allowToolRound(row: UsageRow | null, ratio: number, limit: number): MeterResult {
  const current = row ?? { messageCount: 0, toolRoundCount: 0 };
  const cap = ratio * Math.max(1, Math.min(current.messageCount, limit));
  if (current.toolRoundCount < cap) {
    const next = { ...current, toolRoundCount: current.toolRoundCount + 1 };
    return { allowed: true, row: next, count: next.toolRoundCount };
  }
  return { allowed: false, row: current, count: -1 };
}
