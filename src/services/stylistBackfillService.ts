/**
 * Fills `style_attributes.categorization.stylist` for wardrobe items saved
 * before the vision prompt asked for it, or tagged at an older stylist version.
 * Items with a photo are re-tagged from a small thumbnail (flat lay first),
 * six per call (3MB at most), each image labelled with its item id; items
 * with no photo use the stored text analysis. An item whose photo does not
 * load waits for a later visit. Two failed photo calls stop the photo path for
 * six hours. Each item is sent at most once
 * per install per tag version, and a visit sends at most 300 items.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mapLimited } from '../lib/mapLimited';
import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import {
  normalizeModelStylist,
  PHOTO_CATEGORIES,
  STYLIST_VERSION,
  type ModelStylistAttributes,
} from '../features/stylist/attributes/resolve';
import {
  PHOTO_FIELD_LINES,
  PHOTO_FIELDS,
  STYLE_FIELD_MEANINGS,
  STYLIST_VISION_SCHEMA,
} from '../features/stylist/attributes/visionStylist';

type BackfillResponse = { items: Array<{ id: string } & ModelStylistAttributes> };

export interface InlineImage {
  data: string;
  mimeType: string;
}
export type BackfillPart = { text: string } | { inlineData: InlineImage };
export type BackfillSource = 'text' | 'image';

export interface BackfillDeps {
  /** Text-only call, for items without a usable photo. */
  generate?: (prompt: string, schema: Record<string, unknown>) => Promise<BackfillResponse>;
  /** Photo call: the prompt, then each item's id label followed by its image. */
  generateWithImages?: (parts: BackfillPart[], schema: Record<string, unknown>) => Promise<BackfillResponse>;
  /** A small inline image for a URL; null when it cannot be loaded. */
  loadImage?: (url: string) => Promise<InlineImage | null>;
  save?: (itemId: string, stylist: ModelStylistAttributes, source?: BackfillSource) => Promise<void>;
  storage?: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
  /** Clock, for the photo-path cool-down. */
  now?: () => number;
}

/** Versioned with STYLIST_VERSION so a new tag version sends every item once more. */
const ATTEMPTED_KEY = `gem_stylist_backfill_attempted_v${STYLIST_VERSION}`;
const DEFAULT_BATCH_SIZE = 20;
/** Hard ceiling of items per visit; a larger wardrobe is spread over visits. */
const MAX_ITEMS_PER_VISIT = 300;
/** Photos per image call: keeps each call small while sharing the prompt. */
const IMAGE_BATCH_SIZE = 6;
/** Base64 characters of photos per call. */
const IMAGE_BATCH_MAX_CHARS = 3_000_000;
/** Photo fetches in flight at once. */
const IMAGE_LOAD_CONCURRENCY = 6;
/** Failed photo calls in one visit before the photo path stops. */
const MAX_PHOTO_FAILURES = 2;
/** After the photo path stops, it is skipped for this long; the text path still runs. */
const PHOTO_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const PHOTO_FAILED_AT_KEY = 'gem_stylist_backfill_photo_failed_at';
const MAX_OUTPUT_TOKENS = 4000;

const ALL_PROPERTIES = STYLIST_VISION_SCHEMA.properties as Record<string, unknown>;
/** The text path cannot see the photo, so it is not asked for the photo fields. */
const TEXT_PROPERTIES = Object.fromEntries(Object.entries(ALL_PROPERTIES).filter(([field]) => !PHOTO_FIELDS.includes(field)));

const responseSchema = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: { type: 'object', properties: { id: { type: 'string' }, ...properties }, required: ['id', ...required] },
    },
  },
  required: ['items'],
});

const RESPONSE_SCHEMA = responseSchema(TEXT_PROPERTIES);
const IMAGE_RESPONSE_SCHEMA = responseSchema({
  ...ALL_PROPERTIES,
  category: { type: 'string', enum: [...PHOTO_CATEGORIES] },
  gender: { type: 'string', enum: ['female', 'male', 'unisex'] },
  // Without these the model may skip them, leaving an item's old name-based guess (and its review flag) in place.
}, ['category', 'gender', 'confidence', 'formality', 'warmth']);
/** Fields a version 4 re-tag refreshes: the photo fields and the photo category. */
const PHOTO_RETAG_FIELDS = [...PHOTO_FIELDS, 'photoCategory'];

const SYSTEM_INSTRUCTION =
  'You label wardrobe items for a fashion stylist. Use only the item details given. Return one entry per item id.';
const IMAGE_SYSTEM_INSTRUCTION =
  'You label wardrobe items for a fashion stylist from their photos. Return one entry per item id.';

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
    ...FIELD_LINES,
    '',
    'Items:',
    ...items.map(i => JSON.stringify(describe(i))),
  ].join('\n');
}

const FIELD_LINES = [
  '- formality 1-5: 1 athletic or lounge, 2 casual, 3 smart casual, 4 business, 5 formal or evening',
  '- formalityMax: highest level this item can be styled up to; equal to formality if single-purpose',
  '- warmth 1-5: 1 hot weather only, 2 light, 3 mid-weight, 4 warm, 5 deep winter',
  '- colorValue light|mid|dark; patternScale solid|small|bold; statement true|false',
  '- coverage low|medium|high; activity everyday|athletic|swim|lounge|sleep; confidence 0.0-1.0',
  ...STYLE_FIELD_MEANINGS.map(([field, values, meaning]) => `- ${field} ${values.join('|')}: ${meaning}`),
];

/** The photo of an item: flat lay first, else the original; null when it has none. */
const photoOf = (item: SavedWardrobeItem): string | null => item.flat_lay_url || item.image_url || null;

/** Photo prompt: the field list, then one id label per photo. Exported for tests. */
export function buildImageParts(batch: Array<{ item: SavedWardrobeItem; image: InlineImage }>): BackfillPart[] {
  const prompt = [
    'Each photo below is one wardrobe item, labelled with its item id. Judge each item from the photo and return its stylist attributes:',
    ...FIELD_LINES,
    ...PHOTO_FIELD_LINES.map(([field, values, meaning]) => `- ${field} ${values}: ${meaning}`),
    `- category ${PHOTO_CATEGORIES.join('|')}: what the photo shows, whatever the name says; outfit_set when it shows more than one garment sold or worn as one piece (then also give setContents)`,
    '- gender female|male|unisex: who the piece is cut for, from its shape and styling; unisex when it is worn the same by anyone (most sneakers, plain tees)',
    '- confidence 0.0-1.0: how sure you are from the photo',
    'Read category, colour, print and mood from the photo, not from the name.',
  ].join('\n');
  const parts: BackfillPart[] = [{ text: prompt }];
  for (const { item, image } of batch) {
    const category = item.category_override ?? item.category_type ?? null;
    parts.push({ text: `Item id "${item.id}": ${item.name}${category ? ` (${category})` : ''}` });
    parts.push({ inlineData: image });
  }
  return parts;
}

async function defaultGenerateWithImages(parts: BackfillPart[], schema: Record<string, unknown>): Promise<BackfillResponse> {
  const { GeminiService } = require('./ai/base/GeminiService') as typeof import('./ai/base/GeminiService');
  return new GeminiService('backfill').generateStructuredWithParts<BackfillResponse>(
    parts,
    schema,
    IMAGE_SYSTEM_INSTRUCTION,
    MAX_OUTPUT_TOKENS,
    { thinkingConfig: { thinkingBudget: 0 } },
  );
}

async function defaultLoadImage(url: string): Promise<InlineImage | null> {
  const { thumbnailInlineData } = require('./ai/imageInlineData') as typeof import('./ai/imageInlineData');
  return thumbnailInlineData(url);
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

/** The fields version 2 added (style facts). */
const STYLE_FIELDS = STYLE_FIELD_MEANINGS.map(([field]) => field);

/**
 * The style_attributes to write for a backfill result. An item with no
 * stylist block gets every model field. An existing block is re-tagged: it
 * gains only the fields added after its version (the six style fields below
 * version 2, the photo fields below version 3) and the version, and keeps
 * every other field (formality, warmth, confidence, stylistSource ...).
 * attribute_overrides is a separate column and is never touched. Exported for tests.
 */
export function mergeBackfillStylist(
  current: Record<string, any>,
  stylist: ModelStylistAttributes,
  source: BackfillSource = 'text',
): Record<string, any> {
  const categorization = current.categorization ?? {};
  const existing = categorization.stylist;
  if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
    return { ...current, categorization: { ...categorization, stylist, stylistSource: `${source}_backfill` } };
  }
  // A photo re-tag is better evidence than the stored guess (often made from the name alone), so
  // every field it returns, confidence included, replaces the stored one. Fields it does not
  // return are kept. User edits live in attribute_overrides and are untouched.
  if (source === 'image') {
    return {
      ...current,
      categorization: { ...categorization, stylist: { ...existing, ...stylist, stylistVersion: STYLIST_VERSION } },
    };
  }
  const version = typeof existing.stylistVersion === 'number' ? existing.stylistVersion : 1;
  const newFields = [...(version < 2 ? STYLE_FIELDS : []), ...(version < 4 ? PHOTO_RETAG_FIELDS : [])];
  const styleOnly = Object.fromEntries(
    newFields.filter(f => (stylist as Record<string, unknown>)[f] !== undefined).map(f => [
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
async function defaultSave(itemId: string, stylist: ModelStylistAttributes, source: BackfillSource = 'text'): Promise<void> {
  const { supabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  const { data, error } = await supabase.from('fashion_items').select('style_attributes').eq('id', itemId).single();
  if (error) throw new Error(error.message);
  const current = (data?.style_attributes as Record<string, any> | null) ?? {};
  const updated = mergeBackfillStylist(current, stylist, source);
  const { error: updateError } = await supabase.from('fashion_items').update({ style_attributes: updated }).eq('id', itemId);
  if (updateError) throw new Error(updateError.message);
}

export class StylistBackfillService {
  private readonly generate: NonNullable<BackfillDeps['generate']>;
  private readonly generateWithImages: NonNullable<BackfillDeps['generateWithImages']>;
  private readonly loadImage: NonNullable<BackfillDeps['loadImage']>;
  private readonly save: NonNullable<BackfillDeps['save']>;
  private readonly storage: NonNullable<BackfillDeps['storage']>;
  private readonly now: () => number;
  private inFlight: Promise<{ processed: number; remaining: number }> | null = null;

  constructor(deps: BackfillDeps = {}) {
    this.generate = deps.generate ?? defaultGenerate;
    this.generateWithImages = deps.generateWithImages ?? defaultGenerateWithImages;
    this.loadImage = deps.loadImage ?? defaultLoadImage;
    this.save = deps.save ?? defaultSave;
    this.storage = deps.storage ?? AsyncStorage;
    this.now = deps.now ?? Date.now;
  }

  /** True while a recent photo-path failure is cooling down. */
  private async photoCoolingDown(): Promise<boolean> {
    try {
      const raw = await this.storage.getItem(PHOTO_FAILED_AT_KEY);
      const at = raw ? Number(raw) : NaN;
      return Number.isFinite(at) && this.now() - at < PHOTO_COOLDOWN_MS;
    } catch {
      return false;
    }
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

  private async persistAttempted(attempted: Set<string>): Promise<void> {
    try {
      await this.storage.setItem(ATTEMPTED_KEY, JSON.stringify([...attempted]));
    } catch {
      // storage is a convenience; a lost write only means a possible resend
    }
  }

  /** Saves each returned item of a batch; returns how many were saved. */
  private async saveBatch(
    batch: SavedWardrobeItem[],
    response: BackfillResponse,
    attempted: Set<string>,
    source: BackfillSource,
  ): Promise<number> {
    let saved = 0;
    const byId = new Map((Array.isArray(response?.items) ? response.items : []).map(r => [r?.id, r]));
    for (const item of batch) {
      attempted.add(item.id);
      const raw = byId.get(item.id) as unknown as (Record<string, unknown> & { category?: unknown }) | undefined;
      // The photo call answers `category`; it is stored as photoCategory.
      const { confidence, ...fields } = normalizeModelStylist(
        raw && source === 'image' && raw.category !== undefined ? { ...raw, photoCategory: raw.category } : raw,
      );
      if (!Object.keys(fields).length) continue;
      try {
        const tagged = { ...fields, ...(confidence === undefined ? {} : { confidence }), stylistVersion: STYLIST_VERSION };
        await this.save(item.id, tagged, source);
        saved += 1;
      } catch {
        // e.g. a shared catalogue row this user cannot update: do not retry it every visit
      }
    }
    await this.persistAttempted(attempted);
    return saved;
  }

  private async runOnce(items: SavedWardrobeItem[], opts: { batchSize?: number; maxBatches?: number }) {
    const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
    /** Per-visit cap, in items, across photo and text calls. */
    const cap = opts.maxBatches !== undefined ? Math.min(MAX_ITEMS_PER_VISIT, batchSize * opts.maxBatches) : MAX_ITEMS_PER_VISIT;
    const attempted = await this.loadAttempted();
    const pending = items.filter(i => this.needsBackfill(i) && !attempted.has(i.id));
    const visit = pending.slice(0, cap);
    let processed = 0;

    // Photo path: items with a photo, six per call within the byte budget.
    // Items whose photo does not load are left for a later visit (not text-tagged).
    const withPhoto = visit.filter(i => !!photoOf(i));
    if (withPhoto.length && !(await this.photoCoolingDown())) {
      const loaded = await mapLimited(withPhoto, IMAGE_LOAD_CONCURRENCY, async item => {
        try {
          return { item, image: await this.loadImage(photoOf(item)!) };
        } catch {
          return { item, image: null };
        }
      });
      const photos = loaded.filter((p): p is { item: SavedWardrobeItem; image: InlineImage } => !!p.image);
      const batches: Array<typeof photos> = [];
      let chars = 0;
      for (const p of photos) {
        const last = batches[batches.length - 1];
        if (!last || last.length >= IMAGE_BATCH_SIZE || chars + p.image.data.length > IMAGE_BATCH_MAX_CHARS) {
          batches.push([p]);
          chars = p.image.data.length;
        } else {
          last.push(p);
          chars += p.image.data.length;
        }
      }
      let failures = 0;
      for (const batch of batches) {
        let response: BackfillResponse;
        try {
          response = await this.generateWithImages(buildImageParts(batch), IMAGE_RESPONSE_SCHEMA);
        } catch {
          // Transient failure: these items stay eligible. Two failures stop the photo path for a while.
          failures += 1;
          if (failures >= MAX_PHOTO_FAILURES) {
            try {
              await this.storage.setItem(PHOTO_FAILED_AT_KEY, String(this.now()));
            } catch {
              // a lost write only means the photo path may run again sooner
            }
            break;
          }
          continue;
        }
        failures = 0;
        processed += await this.saveBatch(batch.map(p => p.item), response, attempted, 'image');
      }
    }

    // Text path: items with no photo at all.
    const textOnly = visit.filter(i => !photoOf(i));
    for (let b = 0; b * batchSize < textOnly.length; b += 1) {
      const batch = textOnly.slice(b * batchSize, (b + 1) * batchSize);
      let response: BackfillResponse;
      try {
        response = await this.generate(buildPrompt(batch), RESPONSE_SCHEMA);
      } catch {
        continue;
      }
      processed += await this.saveBatch(batch, response, attempted, 'text');
    }

    return { processed, remaining: pending.length - processed };
  }
}

export const stylistBackfillService = new StylistBackfillService();
