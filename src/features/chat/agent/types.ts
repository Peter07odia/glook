/**
 * Tool contract for the Gem chat agent loop. Tools run on the client; their
 * `response` goes back to the model as a functionResponse, and an optional `ui`
 * block renders a card in the chat.
 */
import type { PlannedDay, PlannedOutfit } from '../../planner/types';
import type { SearchResult } from '../../../services/search/GoogleSearchService';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { StylistPrefs } from '../../stylist/engine/scoring';

export type UiBlock =
  | { kind: 'outfit'; outfit: PlannedOutfit; followUps?: string[] }
  | { kind: 'products'; query: string; results: SearchResult[]; followUps?: string[] }
  | { kind: 'choice'; question: string; options: string[] }
  | { kind: 'week_plan_intake' };

export interface ToolContext {
  userId: string;
  userGender: 'male' | 'female' | null;
  /** Gender-filtered, loaded once per turn. */
  wardrobe: SavedWardrobeItem[];
  prefs: StylistPrefs;
  /** YYYY-MM-DD */
  today: string;
  plannerDays: Record<string, PlannedDay>;
  searchProducts: (query: string, opts: { limit: number }) => Promise<SearchResult[]>;
  getForecast: (date: string) => Promise<{
    tempHighF: number;
    tempLowF: number;
    chanceOfRain: number;
    condition: string;
  } | null>;
}

export interface ToolResult {
  response: Record<string, unknown>;
  ui?: UiBlock;
  endsTurn?: boolean;
}

export interface GemTool {
  name: string;
  /** `parameters` is omitted for a tool without arguments (an empty object schema can be rejected). */
  declaration: { name: string; description: string; parameters?: Record<string, unknown> };
  /** Shown while the tool runs. */
  statusLabel: (args: Record<string, unknown>) => string;
  execute: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}
