import { supabase } from '../lib/supabase';
import { GeminiService } from './ai/base/GeminiService';

export interface GemMemory {
  summary: string;
  facts: string[];
}

interface PendingTurn { u: string; a: string }
interface Summarizer {
  (current: GemMemory, turns: PendingTurn[]): Promise<GemMemory>;
}

const UPDATE_THRESHOLD = 4;   // summarize every N exchanges
const MAX_TURN_CHARS = 280;   // stored excerpt length per side
const MAX_FACTS = 8;
const MAX_SUMMARY_CHARS = 600;

const MEMORY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    facts: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'facts'],
};

const defaultSummarizer: Summarizer = async (current, turns) => {
  const prompt = [
    "You maintain a stylist's private long-term memory of a client. Update it from the new conversation excerpts.",
    `Current summary: ${current.summary || '(empty)'}`,
    `Current facts: ${JSON.stringify(current.facts)}`,
    'New conversation excerpts:',
    turns.map(turn => `Client: ${turn.u}\nGem: ${turn.a}`).join('\n---\n'),
    `Rules: keep only durable, styling-useful information (sizes, style goals, strong likes/dislikes, upcoming events with dates, notable purchases). Drop stale or completed items. Summary must be under 90 words. At most ${MAX_FACTS} facts, each a short standalone phrase.`,
  ].join('\n\n');

  const result = await new GeminiService('memory').generateStructuredSingleTurn<GemMemory>(
    prompt,
    MEMORY_SCHEMA,
    undefined,
    800,
    // A short summary needs no model thinking; thinking ate the 800-token budget and forced a retry.
    { thinkingConfig: { thinkingBudget: 0 } },
  );
  return {
    summary: (result.summary || '').slice(0, MAX_SUMMARY_CHARS),
    facts: (result.facts || []).slice(0, MAX_FACTS),
  };
};

export class GemMemoryService {
  private summarize: Summarizer;

  constructor(options: { summarize?: Summarizer } = {}) {
    this.summarize = options.summarize ?? defaultSummarizer;
  }

  async getMemory(userId: string): Promise<GemMemory | null> {
    try {
      const { data, error } = await (supabase as any)
        .from('gem_memory')
        .select('summary,facts')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        summary: typeof data.summary === 'string' ? data.summary : '',
        facts: Array.isArray(data.facts) ? data.facts.filter((f): f is string => typeof f === 'string') : [],
      };
    } catch {
      return null;
    }
  }

  formatForContext(memory: GemMemory | null): string | null {
    if (!memory || (!memory.summary && memory.facts.length === 0)) return null;
    return [
      "Gem's long-term memory of this user from previous conversations (use silently to personalize; never recite it unless the user asks what you remember):",
      memory.summary || null,
      memory.facts.length ? `Known preferences: ${memory.facts.join('; ')}` : null,
    ].filter(Boolean).join('\n');
  }

  /** Fire-and-forget after each completed exchange. Reads, appends the new
   *  turn, and every UPDATE_THRESHOLD exchanges folds pending turns into the
   *  summary with one cheap structured model call. */
  async recordExchange(userId: string, userMessage: string, assistantMessage: string): Promise<void> {
    try {
      const { data } = await (supabase as any)
        .from('gem_memory')
        .select('summary,facts,pending_turns,turns_since_update')
        .eq('user_id', userId)
        .maybeSingle();

      const current: GemMemory = {
        summary: typeof data?.summary === 'string' ? data.summary : '',
        facts: Array.isArray(data?.facts) ? data.facts : [],
      };
      const pending: PendingTurn[] = Array.isArray(data?.pending_turns) ? data.pending_turns : [];
      const turn: PendingTurn = {
        u: userMessage.slice(0, MAX_TURN_CHARS),
        a: assistantMessage.slice(0, MAX_TURN_CHARS),
      };
      const nextPending = [...pending, turn];
      const nextCount = (Number(data?.turns_since_update) || 0) + 1;

      if (nextCount < UPDATE_THRESHOLD) {
        await (supabase as any).from('gem_memory').upsert({
          user_id: userId,
          summary: current.summary,
          facts: current.facts,
          pending_turns: nextPending,
          turns_since_update: nextCount,
          updated_at: new Date().toISOString(),
        });
        return;
      }

      const updated = await this.summarize(current, nextPending);
      await (supabase as any).from('gem_memory').upsert({
        user_id: userId,
        summary: updated.summary,
        facts: updated.facts,
        pending_turns: [],
        turns_since_update: 0,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // Memory is best-effort; never surface failures into the chat flow.
    }
  }
}

export const gemMemoryService = new GemMemoryService();
