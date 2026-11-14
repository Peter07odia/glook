/**
 * Small pure decisions the chat screen makes around the Gem agent: the flag,
 * which sends go to the agent, which final messages to drop, and what the
 * loading footer shows.
 */
import type { ChatMessage } from '../types';

/** `EXPO_PUBLIC_GEM_AGENT_V2` is on only when set to exactly 'true'. */
export function parseGemAgentFlag(value: string | undefined): boolean {
  return value === 'true';
}

/**
 * Image attachments and an open weekly-intake question stay on the existing
 * path; everything else typed goes to the agent when the flag is on.
 */
export function shouldUseGemAgent(input: {
  enabled: boolean;
  hasAttachment: boolean;
  hasActiveWeeklyIntake: boolean;
}): boolean {
  return input.enabled && !input.hasAttachment && !input.hasActiveWeeklyIntake;
}

/** A final assistant message with nothing to show (e.g. stopped before any text). */
export function isEmptyAgentMessage(message: ChatMessage): boolean {
  return !(message.text ?? '').trim()
    && !message.outfitData
    && !message.weeklyPlanData
    && !message.searchResults?.length
    && !message.quickPrompts?.length;
}

/**
 * The loading footer while a turn runs: typing dots until text arrives, and
 * the tool's status label whenever a tool is running. Null hides it.
 */
export function agentFooterState(input: {
  isRunning: boolean;
  statusLabel: string | null;
  placeholderText: string;
}): { label: string | null } | null {
  if (!input.isRunning) return null;
  if (input.statusLabel) return { label: input.statusLabel };
  return input.placeholderText.trim() ? null : { label: null };
}

export function hasSuggestionItems(message: ChatMessage): boolean {
  return !!message.outfitData?.items?.some(item => item.source === 'suggestion');
}
