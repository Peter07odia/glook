/**
 * The Gem agent loop: stream a model turn, run any tool calls, feed the
 * results back, for at most `maxRounds` rounds. Tools that show a card end the
 * turn. Model parts are appended verbatim so thought signatures survive.
 */
import type { Content, Part } from '@google/genai';
import type { ModelTurn, StreamTurnRequest } from '../../../services/ai/base/GeminiService';
import type { GemTool, ToolContext, ToolResult, UiBlock } from './types';

export const DEFAULT_MAX_ROUNDS = 4;
export const TURN_FALLBACK_TEXT = "I couldn't finish that. Try rephrasing?";
export const MAX_CALLS_PER_ROUND = 4;
/** Calls that cost money per execution, capped per user turn. */
const PAID_TOOLS: ReadonlySet<string> = new Set(['search_products']);
export const MAX_PAID_CALLS_PER_TURN = 2;

/**
 * After one of these tools succeeds, the next round must call a tool from its list.
 * Without this the model can write "Here's the look" and stop, leaving a lead-in with no card.
 */
const REQUIRED_NEXT: Readonly<Record<string, readonly string[]>> = {
  build_outfit: ['present_outfit', 'build_outfit', 'search_wardrobe', 'ask_choice'],
};

const TOO_MANY_CALLS ={ error: 'Too many calls in one step' };
const SEARCH_LIMIT = { error: 'Search limit reached for this message' };
const OUT_OF_STEPS = { error: 'Out of steps' };

export interface GemTurnInput {
  systemInstruction: string;
  history: Content[];
  userText: string;
  tools: GemTool[];
  ctx: ToolContext;
  streamTurn: (req: StreamTurnRequest) => Promise<ModelTurn>;
  signal?: AbortSignal;
  onText?: (accumulated: string) => void;
  onToolStart?: (label: string) => void;
  maxRounds?: number;
}

export interface GemTurnResult {
  text: string;
  ui: UiBlock[];
  toolCalls: Array<{ name: string; args: Record<string, unknown>; ok: boolean }>;
  aborted: boolean;
  rounds: number;
}

const joinText = (a: string, b: string): string => (a && b ? `${a}\n\n${b}` : a || b);

const errorMessage = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'Tool failed');

const hasError = (result: ToolResult): boolean =>
  Object.prototype.hasOwnProperty.call(result.response, 'error');

/** History plus the user's text, merged into a trailing user turn so roles alternate. */
function startContents(history: Content[], userText: string): Content[] {
  const contents = history.map(c => ({ ...c, parts: [...(c.parts ?? [])] }));
  const last = contents[contents.length - 1];
  const lastText = last?.parts?.length === 1 ? last.parts[0].text : undefined;
  if (last?.role === 'user' && typeof lastText === 'string') {
    contents[contents.length - 1] = { role: 'user', parts: [{ text: joinText(lastText, userText) }] };
  } else {
    contents.push({ role: 'user', parts: [{ text: userText }] });
  }
  return contents;
}

async function runTool(tool: GemTool | undefined, args: Record<string, unknown>, input: GemTurnInput): Promise<ToolResult> {
  if (!tool) return { response: { error: 'Unknown tool' } };
  input.onToolStart?.(tool.statusLabel(args));
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<ToolResult>(resolve => {
      timer = setTimeout(() => resolve({ response: { error: 'That took too long. Try a simpler request.' } }), TOOL_TIMEOUT_MS);
    });
    const outcome = await Promise.race([tool.execute(args, input.ctx), timeout]);
    return outcome;
  } catch (e) {
    return { response: { error: errorMessage(e) } };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** A tool that has not answered by then is reported to the model as an error, so a turn never hangs. */
const TOOL_TIMEOUT_MS = 20_000;

export async function runGemTurn(input: GemTurnInput): Promise<GemTurnResult> {
  const maxRounds = input.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const { signal } = input;
  const toolsByName = new Map(input.tools.map(t => [t.name, t]));
  const declarations = input.tools.length ? [{ functionDeclarations: input.tools.map(t => t.declaration) }] : undefined;
  const contents = startContents(input.history, input.userText);
  const result: GemTurnResult = { text: '', ui: [], toolCalls: [], aborted: false, rounds: 0 };
  let paidCalls = 0;
  let requiredNext: string[] = [];

  while (result.rounds < maxRounds) {
    if (signal?.aborted) {
      result.aborted = true;
      break;
    }
    result.rounds += 1;
    const before = result.text;
    let turn: ModelTurn;
    try {
      turn = await input.streamTurn({
        systemInstruction: input.systemInstruction,
        contents,
        tools: declarations,
        ...(declarations && requiredNext.length
          ? { toolConfig: { functionCallingConfig: { mode: 'ANY' as const, allowedFunctionNames: requiredNext } } }
          : {}),
        signal,
        onText: (_delta, accumulated) => input.onText?.(joinText(before, accumulated)),
      });
    } catch (e) {
      // A later round failing must not lose a card or text already produced.
      if (result.rounds > 1 && (result.ui.length || result.text)) {
        result.aborted = !!signal?.aborted;
        break;
      }
      throw e;
    }

    result.text = joinText(result.text, turn.text);
    if (turn.parts.length) contents.push({ role: 'model', parts: turn.parts as Part[] });
    if (turn.aborted) {
      result.aborted = true;
      break;
    }
    if (!turn.functionCalls.length) {
      break;
    }

    const responses: Part[] = [];
    let endsTurn = false;
    let anyError = false;
    const nextRequired = new Set<string>();
    // The model never sees results from the last round, so its calls are answered, not run.
    const finalRound = result.rounds >= maxRounds;
    for (const [index, call] of turn.functionCalls.entries()) {
      if (signal?.aborted) {
        result.aborted = true;
        break;
      }
      const args = call.args && typeof call.args === 'object' ? call.args : {};
      let outcome: ToolResult;
      if (finalRound) outcome = { response: OUT_OF_STEPS };
      else if (index >= MAX_CALLS_PER_ROUND) outcome = { response: TOO_MANY_CALLS };
      else if (PAID_TOOLS.has(call.name) && paidCalls >= MAX_PAID_CALLS_PER_TURN) outcome = { response: SEARCH_LIMIT };
      else {
        if (PAID_TOOLS.has(call.name)) paidCalls += 1;
        outcome = await runTool(toolsByName.get(call.name), args, input);
      }
      const ok = !hasError(outcome);
      result.toolCalls.push({ name: call.name, args, ok });
      if (ok && outcome.ui) result.ui.push(outcome.ui);
      if (ok && outcome.endsTurn) endsTurn = true;
      if (!ok) anyError = true;
      if (ok) for (const name of REQUIRED_NEXT[call.name] ?? []) if (toolsByName.has(name)) nextRequired.add(name);
      responses.push({
        functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response: outcome.response },
      });
    }
    if (result.aborted) break;
    contents.push({ role: 'user', parts: responses });
    requiredNext = [...nextRequired];
    if (endsTurn && !anyError) {
      break;
    }
  }

  if (!result.aborted && !result.text && !result.ui.length) result.text = TURN_FALLBACK_TEXT;
  return result;
}
