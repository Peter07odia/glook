/**
 * Argument parsing and wardrobe helpers shared by the Gem tools. Model
 * arguments are untrusted JSON, so every reader tolerates a wrong type.
 */
import type { WardrobeCategory } from '../../../planner/types';
import { STYLIST_LEVEL_LABELS } from '../../../wardrobe/wardrobeItemDetails';
import { toEngineItems, type EngineItem } from '../../../stylist/engine/engineItem';
import type { StylistAttributes } from '../../../stylist/types';
import type { ToolContext } from '../types';
import { GARMENT_KINDS, garmentKindsOf, isGarmentKind, type GarmentKind } from '../../../wardrobe/garmentKind';

export const MAX_TOOL_ITEMS = 25;

export const WARDROBE_CATEGORIES: readonly WardrobeCategory[] = [
  'tops',
  'bottoms',
  'dresses',
  'outfit_set',
  'outerwear',
  'footwear',
  'accessories',
];

export const COLOR_FAMILIES = [
  'black', 'white', 'grey', 'beige', 'brown', 'blue', 'green',
  'red', 'pink', 'yellow', 'orange', 'purple', 'metallic',
] as const;

export const isWardrobeCategory = (value: unknown): value is WardrobeCategory =>
  typeof value === 'string' && (WARDROBE_CATEGORIES as readonly string[]).includes(value);

export function str(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function num(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key];
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

export function strList(args: Record<string, unknown>, key: string): string[] {
  const value = args[key];
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(v => v.trim());
}

export const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const clampLevel = (n: number): number => Math.min(5, Math.max(1, Math.round(n)));

/** Dressiness band from min/max arguments, or undefined when neither is given. */
export function dressinessArg(args: Record<string, unknown>): [number, number] | undefined {
  const min = num(args, 'dressinessMin');
  const max = num(args, 'dressinessMax');
  if (min === undefined && max === undefined) return undefined;
  const lo = clampLevel(min ?? 1);
  const hi = clampLevel(max ?? 5);
  return lo <= hi ? [lo, hi] : [hi, lo];
}

const levelLabel = (kind: 'formality' | 'warmth', level: number): string =>
  STYLIST_LEVEL_LABELS[kind][clampLevel(level) - 1];

/** Phase 2 label for an item's dressiness, as a range for versatile items. */
export function dressinessLabel(attrs: StylistAttributes): string {
  const lo = levelLabel('formality', attrs.formality);
  const max = attrs.formalityMax ?? attrs.formality;
  return max > attrs.formality ? `${lo} to ${levelLabel('formality', max)}` : lo;
}

export const warmthLabel = (attrs: StylistAttributes): string => levelLabel('warmth', attrs.warmth);

const engineCache = new WeakMap<ToolContext, EngineItem[]>();

/** The context's wardrobe as engine items (gender-filtered), computed once per context. */
export function engineItemsOf(ctx: ToolContext): EngineItem[] {
  let items = engineCache.get(ctx);
  if (!items) {
    items = toEngineItems(ctx.wardrobe, ctx.userGender);
    engineCache.set(ctx, items);
  }
  return items;
}

const kindCache = new WeakMap<ToolContext, Map<string, GarmentKind[]>>();

/** Garment kinds of each engine item, by id, computed once per context. */
export function kindsByIdOf(ctx: ToolContext): Map<string, GarmentKind[]> {
  let kinds = kindCache.get(ctx);
  if (!kinds) {
    const savedById = new Map(ctx.wardrobe.map(i => [i.id, i]));
    kinds = new Map();
    for (const item of engineItemsOf(ctx)) {
      const saved = savedById.get(item.id);
      kinds.set(item.id, saved ? garmentKindsOf(saved as Parameters<typeof garmentKindsOf>[0], item.category) : []);
    }
    kindCache.set(ctx, kinds);
  }
  return kinds;
}

/** The `kinds` argument: known garment kinds, unknown ones reported separately. */
export function kindsArg(args: Record<string, unknown>): { kinds: GarmentKind[]; unknown: string[] } {
  const raw = strList(args, 'kinds').map(k => k.trim().toLowerCase());
  return { kinds: [...new Set(raw.filter(isGarmentKind))], unknown: raw.filter(k => !isGarmentKind(k)) };
}

export const KINDS_SCHEMA = { type: 'array', items: { type: 'string', enum: [...GARMENT_KINDS] } } as const;

export const errorResult = (error: string) => ({ response: { error } });

/** A formality band as Phase 2 labels, e.g. "Business to Formal". */
export function bandLabel([lo, hi]: readonly [number, number]): string {
  const a = levelLabel('formality', lo);
  return lo === hi ? a : `${a} to ${levelLabel('formality', hi)}`;
}

/**
 * Maps model-supplied ids to wardrobe ids, ignoring case. History shows ids as
 * "#" plus the first 8 characters, so a unique prefix (6+ characters, "#"
 * optional) resolves too.
 */
export function resolveItemIds(
  ids: string[],
  known: Iterable<string>,
): { resolved: string[]; unknown: string[]; ambiguous: string[] } {
  const all = [...known];
  const resolved: string[] = [];
  const unknown: string[] = [];
  const ambiguous: string[] = [];
  for (const raw of ids) {
    const id = raw.replace(/^#/, '').toLowerCase();
    const exact = all.find(k => k.toLowerCase() === id);
    if (exact) {
      resolved.push(exact);
      continue;
    }
    const matches = id.length >= 6 ? all.filter(k => k.toLowerCase().startsWith(id)) : [];
    if (matches.length === 1) resolved.push(matches[0]);
    else if (matches.length > 1) ambiguous.push(raw);
    else unknown.push(raw);
  }
  return { resolved: [...new Set(resolved)], unknown, ambiguous };
}

/** The error for ids that did not resolve, or null when all did. */
export function idError(r: { unknown: string[]; ambiguous: string[] }): string | null {
  if (r.ambiguous.length) return `Ambiguous item id: ${r.ambiguous.join(', ')}`;
  if (r.unknown.length) return `Unknown item ids: ${r.unknown.join(', ')}`;
  return null;
}
