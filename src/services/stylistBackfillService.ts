/**
 * Fills `style_attributes.categorization.stylist` for wardrobe items saved
 * before the vision prompt asked for it, or tagged at an older stylist version.
 * Text-only: sends the stored analysis (name, tags), never the image. Each
 * item is sent at most once per install per tag version.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import {
  normalizeModelStylist,
  STYLIST_VERSION,
  type ModelStylistAttributes,
} from '../features/stylist/attributes/resolve';
import { STYLE_FIELD_MEANINGS, STYLIST_VISION_SCHEMA } from '../features/stylist/attributes/visionStylist';

type BackfillResponse = { items: Array<{ id: string } & ModelStylistAttributes> };

export interface BackfillDeps {
  generate?: (prompt: string, schema: Record<string, unknown>) => Promise<BackfillResponse>;
  save?: (itemId: string, stylist: ModelStylistAttributes) => Promise<void>;
  storage?: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
}

/** Versioned with STYLIST_VERSION so a new tag version sends every item once more. */
const ATTEMPTED_KEY = `gem_stylist_backfill_attempted_v${STYLIST_VERSION}`;
const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_MAX_BATCHES = 5;
const MAX_OUTPUT_TOKENS = 4000;

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, ...(STYLIST_VISION_SCHEMA.properties as Record<string, unknown>) },
        required: ['id'],
      },
    },
  },
  required: ['items'],
};

const SYSTEM_INSTRUCTION =
  'You label wardrobe items for a fashion stylist. Use only the item details given. Return one entry per item id.';

function describe(item: SavedWardrobeItem): Record<string, unknown> {
  const cat = item.style_attributes?.categorization ?? {};
  const description = typeof cat.description === 'string' ? cat.description.slice(0, 200) : undefined;
  return {
    id: item.id,
    name: item.name,
    category: item.category_override ?? item.category_type ?? cat.categoryType ?? null,
    subCategory: cat.detectedSubCategory ?? null,
    description,
    colors: cat.colors ?? null,
    materials: cat.materials ?? [],
    patterns: cat.patterns ?? [],
    occasions: cat.occasions ?? [],
    seasons: cat.seasons ?? [],
  };
}

function buildPrompt(items: SavedWardrobeItem[]): string {
  return [
    'For each wardrobe item below, return its stylist attributes:',
    '- formality 1-5: 1 athletic or lounge, 2 casual, 3 smart casual, 4 business, 5 formal or evening',
    '- formalityMax: highest level this item can be styled up to; equal to formality if single-purpose',
    '- warmth 1-5: 1 hot weather only, 2 light, 3 mid-weight, 4 warm, 5 deep winter',
    '- colorValue light|mid|dark; patternScale solid|small|bold; statement true|false',
    '- coverage low|medium|high; activity everyday|athletic|swim|lounge|sleep; confidence 0.0-1.0',
    ...STYLE_FIELD_MEANINGS.map(([field, values, meaning]) => `- ${field} ${values.join('|')}: ${meaning}`),
    '',
    'Items:',
    ...items.map(i => JSON.stringify(describe(i))),
  ].join('\n');
}

async function defaultGenerate(prompt: string, schema: Record<string, unknown>): Promise<BackfillResponse> {
  const { GeminiService } = require('./ai/base/GeminiService') as typeof import('./ai/base/GeminiService');
  return new GeminiService('backfill').generateStructuredSingleTurn<BackfillResponse>(
    prompt,
    schema,
    SYSTEM_INSTRUCTION,
    MAX_OUTPUT_TOKENS,
    { thinkingConfig: { thinkingBudget: 0 } },
  );
}

/** The fields a re-tag adds to an existing stylist block. */
const STYLE_FIELDS = STYLE_FIELD_MEANINGS.map(([field]) => field);

/**
 * The style_attributes to write for a backfill result. An item with no
 * stylist block gets every model field. An existing block is re-tagged: it
 * gains only the six style fields and the version, and keeps every other
 * field (formality, warmth, confidence, stylistSource ...). Exported for tests.
 */
export function mergeBackfillStylist(
  current: Record<string, any>,
  stylist: ModelStylistAttributes,
): Record<string, any> {
  const categorization = current.categorization ?? {};
  const existing = categorization.stylist;
  if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
    return { ...current, categorization: { ...categorization, stylist, stylistSource: 'text_backfill' } };
  }
  const styleOnly = Object.fromEntries(
    STYLE_FIELDS.filter(f => (stylist as Record<string, unknown>)[f] !== undefined).map(f => [
      f,
      (stylist as Record<string, unknown>)[f],
    ]),
  );
  return {
    ...current,
    categorization: { ...categorization, stylist: { ...existing, ...styleOnly, stylistVersion: STYLIST_VERSION } },
  };
}

/**
 * Read-merge-write of style_attributes only (see mergeBackfillStylist). The
 * attribute_overrides column (user edits) is never written.
 */
async function defaultSave(itemId: string, stylist: ModelStylistAttributes): Promise<void> {
  const { supabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  const { data, error } = await supabase.from('fashion_items').select('style_attributes').eq('id', itemId).single();
  if (error) throw new Error(error.message);
  const current = (data?.style_attributes as Record<string, any> | null) ?? {};
  const updated = mergeBackfillStylist(current, stylist);
  const { error: updateError } = await supabase.from('fashion_items').update({ style_attributes: updated }).eq('id', itemId);
  if (updateError) throw new Error(updateError.message);
}

export class StylistBackfillService {
  private readonly generate: NonNullable<BackfillDeps['generate']>;
  private readonly save: NonNullable<BackfillDeps['save']>;
  private readonly storage: NonNullable<BackfillDeps['storage']>;
  private inFlight: Promise<{ processed: number; remaining: number }> | null = null;

  constructor(deps: BackfillDeps = {}) {
    this.generate = deps.generate ?? defaultGenerate;
    this.save = deps.save ?? defaultSave;
    this.storage = deps.storage ?? AsyncStorage;
  }

  needsBackfill(item: SavedWardrobeItem): boolean {
    const stylist = item.style_attributes?.categorization?.stylist;
    if (!stylist) return true;
    const version = typeof stylist.stylistVersion === 'number' ? stylist.stylistVersion : 1;
    return version < STYLIST_VERSION;
  }

  run(items: SavedWardrobeItem[], opts: { batchSize?: number; maxBatches?: number } = {}) {
    if (!this.inFlight) {
      this.inFlight = this.runOnce(items, opts).finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  private async loadAttempted(): Promise<Set<string>> {
    try {
      const raw = await this.storage.getItem(ATTEMPTED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private async runOnce(items: SavedWardrobeItem[], opts: { batchSize?: number; maxBatches?: number }) {
    const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
    const maxBatches = opts.maxBatches ?? DEFAULT_MAX_BATCHES;
    const attempted = await this.loadAttempted();
    const pending = items.filter(i => this.needsBackfill(i) && !attempted.has(i.id));
    let processed = 0;

    for (let b = 0; b < maxBatches && b * batchSize < pending.length; b += 1) {
      const batch = pending.slice(b * batchSize, (b + 1) * batchSize);
      let response: BackfillResponse;
      try {
        response = await this.generate(buildPrompt(batch), RESPONSE_SCHEMA);
      } catch {
        continue; // transient model failure: these items stay eligible for a later run
      }

      const byId = new Map((Array.isArray(response?.items) ? response.items : []).map(r => [r?.id, r]));
      for (const item of batch) {
        attempted.add(item.id);
        const { confidence, ...fields } = normalizeModelStylist(byId.get(item.id));
        if (!Object.keys(fields).length) continue;
        try {
          const tagged = { ...fields, ...(confidence === undefined ? {} : { confidence }), stylistVersion: STYLIST_VERSION };
          await this.save(item.id, tagged);
          processed += 1;
        } catch {
          // e.g. a shared catalogue row this user cannot update: do not retry it every visit
        }
      }
      try {
        await this.storage.setItem(ATTEMPTED_KEY, JSON.stringify([...attempted]));
      } catch {
        // storage is a convenience; a lost write only means a possible resend
      }
    }

    return { processed, remaining: pending.length - processed };
  }
}

export const stylistBackfillService = new StylistBackfillService();
