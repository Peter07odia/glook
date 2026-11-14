/**
 * React hook that runs one Gem agent turn per send: it owns the
 * AbortController, loads wardrobe, memory and planner state once per turn,
 * builds the system instruction and history, and reports through callbacks.
 * The turn itself is `executeGemAgentTurn`, a plain async function.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModelTurn, StreamTurnRequest } from '../../../services/ai/base/GeminiService';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { PlannedDay } from '../../planner/types';
import type { StylistPrefs } from '../../stylist/engine/scoring';
import type { ChatMessage } from '../types';
import { applyUiBlocks } from './applyUiBlocks';
import { runGemTurn } from './gemAgent';
import { buildAgentHistory } from './modelContext';
import { buildGemSystemInstruction, buildWardrobeOverview } from './systemInstruction';
import { GEM_TOOLS } from './tools';
import type { GemTool, ToolContext } from './types';

export interface GemAgentProfile {
  userGender: 'male' | 'female' | null;
  profileSummary: string;
  stylingDetails?: string | null;
  prefs: StylistPrefs;
}

export interface GemAgentTurnDeps {
  userId: string;
  streamTurn: (req: StreamTurnRequest) => Promise<ModelTurn>;
  /** Chat messages so far; may already include the user message being sent. */
  getMessages: () => ChatMessage[];
  /** Gender-filtered wardrobe. */
  loadWardrobe: () => Promise<SavedWardrobeItem[]>;
  /** Memory formatted for the prompt, or null. */
  loadMemory: () => Promise<string | null>;
  loadPlannerDays: () => Promise<Record<string, PlannedDay>>;
  getProfile: () => GemAgentProfile;
  searchProducts: ToolContext['searchProducts'];
  getForecast: ToolContext['getForecast'];
  /** YYYY-MM-DD; defaults to the device's local date. */
  today?: () => string;
  tools?: GemTool[];
  createMessageId?: () => string;
  /** Called once per turn before any text, so the screen can add a placeholder. */
  onStart?: (messageId: string) => void;
  onStreamText: (messageId: string, text: string) => void;
  onFinal: (messageId: string, message: ChatMessage) => void;
  onWeekPlanIntake: () => void;
  onError: (error: Error) => void;
}

export function localDateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Messages for history: without the placeholder and without the just-sent user text. */
function historyMessages(messages: ChatMessage[], messageId: string, text: string): ChatMessage[] {
  const prior = messages.filter(m => m.id !== messageId);
  const last = prior[prior.length - 1];
  return last?.isUser && last.text.trim() === text.trim() ? prior.slice(0, -1) : prior;
}

export async function executeGemAgentTurn(
  deps: GemAgentTurnDeps,
  text: string,
  run: { messageId: string; signal: AbortSignal; onStatus?: (label: string | null) => void },
): Promise<void> {
  const { messageId, signal } = run;
  let streamed = '';
  try {
    const [wardrobe, memory, plannerDays] = await Promise.all([
      deps.loadWardrobe(),
      deps.loadMemory().catch(() => null),
      deps.loadPlannerDays().catch(() => ({})),
    ]);
    const profile = deps.getProfile();
    const today = deps.today?.() ?? localDateKey();
    const ctx: ToolContext = {
      userId: deps.userId,
      userGender: profile.userGender,
      wardrobe,
      prefs: profile.prefs,
      today,
      plannerDays,
      searchProducts: deps.searchProducts,
      getForecast: deps.getForecast,
    };
    const systemInstruction = buildGemSystemInstruction({
      today,
      profileSummary: profile.profileSummary,
      userGender: profile.userGender,
      memory,
      wardrobeOverview: buildWardrobeOverview(wardrobe),
      stylingDetails: profile.stylingDetails ?? null,
    });

    const result = await runGemTurn({
      systemInstruction,
      history: buildAgentHistory(historyMessages(deps.getMessages(), messageId, text)),
      userText: text,
      tools: deps.tools ?? GEM_TOOLS,
      ctx,
      streamTurn: deps.streamTurn,
      signal,
      onText: accumulated => {
        if (signal.aborted) return;
        streamed = accumulated;
        deps.onStreamText(messageId, accumulated);
      },
      onToolStart: label => {
        if (!signal.aborted) run.onStatus?.(label);
      },
    });

    // A stopped turn never opens the week planner, so it is not described either.
    const blocks = result.aborted ? result.ui.filter(b => b.kind !== 'week_plan_intake') : result.ui;
    const message = applyUiBlocks({ id: messageId, text: result.text, isUser: false, timestamp: new Date() }, blocks);
    deps.onFinal(messageId, message);
    if (!result.aborted && result.ui.some(b => b.kind === 'week_plan_intake')) deps.onWeekPlanIntake();
  } catch (e) {
    if (signal.aborted) {
      deps.onFinal(messageId, { id: messageId, text: streamed, isUser: false, timestamp: new Date() });
    } else {
      deps.onError(e instanceof Error ? e : new Error(String(e)));
    }
  } finally {
    run.onStatus?.(null);
  }
}

export function useGemAgentTurn(deps: GemAgentTurnDeps): {
  send(text: string): Promise<void>;
  stop(): void;
  isRunning: boolean;
  statusLabel: string | null;
} {
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const controllerRef = useRef<AbortController | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setIsRunning(false);
    setStatusLabel(null);
  }, []);

  const send = useCallback(async (text: string) => {
    // A new message replaces a turn still running.
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const current = () => controllerRef.current === controller;
    const d = depsRef.current;
    const messageId = d.createMessageId?.() ?? `gem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setIsRunning(true);
    setStatusLabel(null);
    d.onStart?.(messageId);
    await executeGemAgentTurn(d, text, {
      messageId,
      signal: controller.signal,
      onStatus: label => {
        if (current()) setStatusLabel(label);
      },
    });
    if (current()) {
      controllerRef.current = null;
      setIsRunning(false);
      setStatusLabel(null);
    }
  }, []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { send, stop, isRunning, statusLabel };
}
