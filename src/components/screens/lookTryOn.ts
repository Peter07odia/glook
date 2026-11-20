import type { Hotspot } from '../../services/hotspotModel';
import type { SearchResult } from '../../services/search';
import type { TryOnOutfitPieceLink } from '../../types/navigation';
import { finderSelectionKey } from './finderSelection';

/** Canvas slots. One garment per slot, except accessories (canvas allows 3). */
export type LookSlot = 'outfit_set' | 'tops' | 'bottoms' | 'dress' | 'outerwear' | 'shoes' | 'accessories';

export const MAX_LOOK_ACCESSORIES = 3;
/** Each piece costs a Lens search, so a look is capped. */
export const MAX_LOOK_PIECES = 8;

const SLOT_BY_LABEL: Record<string, LookSlot> = {
  set: 'outfit_set',
  blazer: 'outerwear', jacket: 'outerwear', coat: 'outerwear',
  shirt: 'tops', blouse: 'tops', top: 'tops', 't-shirt': 'tops', sweater: 'tops', cardigan: 'tops', vest: 'tops',
  pants: 'bottoms', jeans: 'bottoms', trousers: 'bottoms', shorts: 'bottoms', skirt: 'bottoms',
  dress: 'dress',
  shoes: 'shoes', boots: 'shoes', sneakers: 'shoes', sandals: 'shoes',
  bag: 'accessories', hat: 'accessories', belt: 'accessories', sunglasses: 'accessories',
  jewelry: 'accessories', accessory: 'accessories', tie: 'accessories', scarf: 'accessories', watch: 'accessories',
};

/** Knit and sleeveless layers worn over a shirt. Alone they are the top; over one, they are the outer layer. */
const MID_LAYER_LABELS = new Set(['sweater', 'cardigan', 'vest']);

/** Detector labels are finer than canvas slots (e.g. "sweater" has no canvas slot of its own). */
export function lookSlotForLabel(label: string): LookSlot | null {
  return SLOT_BY_LABEL[label.trim().toLowerCase()] ?? null;
}

export interface LookPiecePlan {
  key: string;
  hotspot: Hotspot;
  slot: LookSlot;
}

const center = (h: Hotspot) => ({ x: h.bbox.x + h.bbox.w / 2, y: h.bbox.y + h.bbox.h / 2 });
const inside = (h: Hotspot, container: Hotspot) => {
  const c = center(h), b = container.bbox;
  return c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h;
};

/**
 * Turns Finder detections into the pieces a canvas can wear together.
 * Mirrors the canvas's own slot rules so nothing staged is silently replaced:
 * a dress excludes a top and bottom, a set excludes the main garments.
 */
export function planLookPieces(hotspots: Hotspot[]): LookPiecePlan[] {
  const typed = hotspots
    .map(hotspot => ({ hotspot, slot: lookSlotForLabel(hotspot.label) }))
    .filter((entry): entry is { hotspot: Hotspot; slot: LookSlot } => entry.slot !== null)
    .sort((a, b) => b.hotspot.confidence - a.hotspot.confidence);

  // Shirt under a cardigan/vest/sweater: the canvas has one top slot, so the
  // layer over it is worn as outerwear when no jacket or coat takes that slot.
  const tops = typed.filter(entry => entry.slot === 'tops');
  const base = tops.find(entry => !MID_LAYER_LABELS.has(entry.hotspot.label));
  const layer = tops.find(entry => MID_LAYER_LABELS.has(entry.hotspot.label));
  if (base && layer && !typed.some(entry => entry.slot === 'outerwear')) layer.slot = 'outerwear';

  const pieces = typed.filter(entry => entry.slot !== 'outfit_set');
  // A set whose region already has individually detected pieces is better
  // shopped piece by piece; a set with nothing inside it stays whole.
  const sets = typed.filter(entry => entry.slot === 'outfit_set'
    && !pieces.some(piece => piece.slot !== 'shoes' && piece.slot !== 'accessories' && inside(piece.hotspot, entry.hotspot)));

  const chosen: Array<{ hotspot: Hotspot; slot: LookSlot }> = [];
  let accessories = 0;
  for (const entry of [...sets, ...pieces].sort((a, b) => b.hotspot.confidence - a.hotspot.confidence)) {
    if (entry.slot === 'accessories') {
      if (accessories >= MAX_LOOK_ACCESSORIES) continue;
      accessories++;
      chosen.push(entry);
      continue;
    }
    const taken = new Set(chosen.map(item => item.slot));
    if (taken.has(entry.slot)) continue;
    if (taken.has('outfit_set') && ['tops', 'bottoms', 'dress', 'outerwear'].includes(entry.slot)) continue;
    if (entry.slot === 'outfit_set' && ['tops', 'bottoms', 'dress', 'outerwear'].some(slot => taken.has(slot as LookSlot))) continue;
    if (taken.has('dress') && (entry.slot === 'tops' || entry.slot === 'bottoms')) continue;
    if (entry.slot === 'dress' && (taken.has('tops') || taken.has('bottoms'))) continue;
    chosen.push(entry);
  }

  return chosen
    .slice(0, MAX_LOOK_PIECES)
    // Head-to-toe reading order for the review sheet.
    .sort((a, b) => center(a.hotspot).y - center(b.hotspot).y)
    .map(entry => ({ key: finderSelectionKey(entry.hotspot), hotspot: entry.hotspot, slot: entry.slot }));
}

/**
 * Picks the product to put on the avatar. Lens order is relevance, so the
 * first usable listing wins, except a store-verified listing among the top
 * four is preferred: it carries a real price and full product photo.
 */
export function chooseLookMatch(results: Array<SearchResult | null>): { match: SearchResult | null; alternatives: SearchResult[] } {
  const usable = results.filter((item): item is SearchResult => Boolean(item?.image && item?.url));
  const verified = usable.slice(0, 4).find(item => item.finder?.status === 'verified');
  const match = verified ?? usable[0] ?? null;
  return { match, alternatives: usable.filter(item => item !== match).slice(0, 3) };
}

export type LookPieceStatus = 'searching' | 'ready' | 'failed';

export interface LookPiece extends LookPiecePlan {
  status: LookPieceStatus;
  included: boolean;
  match: SearchResult | null;
  alternatives: SearchResult[];
  /** Public URL of this piece cropped from the user's photo; the fallback garment. */
  cropUrl: string | null;
  cropThumbnail: string | null;
}

const SLOT_NAMES: Record<LookSlot, string> = {
  outfit_set: 'Set', tops: 'Top', bottoms: 'Bottom', dress: 'Dress',
  outerwear: 'Outerwear', shoes: 'Shoes', accessories: 'Accessory',
};

export function lookPieceName(piece: Pick<LookPiece, 'hotspot' | 'slot'>): string {
  const label = piece.hotspot.label;
  return label && label !== 'item' && label !== 'set' && label !== 'accessory'
    ? label.charAt(0).toUpperCase() + label.slice(1)
    : SLOT_NAMES[piece.slot];
}

/** A piece can be worn if it has a product, or at least its crop from the photo. */
export function isWearable(piece: LookPiece): boolean {
  return piece.status === 'ready' && Boolean(piece.match?.image || piece.cropUrl);
}

/** Canvas payload. Matched products are worn; unmatched pieces fall back to the photo crop. */
export function toOutfitPieces(pieces: LookPiece[], nonce: number): TryOnOutfitPieceLink[] {
  return pieces.filter(piece => piece.included && isWearable(piece)).map((piece, index) => {
    const product = piece.match;
    return {
      id: `look_${nonce}_${index}`,
      name: product?.title || `${lookPieceName(piece)} from your photo`,
      category: piece.slot,
      image: (product?.image || piece.cropUrl)!,
      ...(product ? { shop: { url: product.url, brand: product.brand, price: product.price } } : {}),
    };
  });
}

/** Wear a different listing, or the photo crop when `next` is null. Nothing is lost: the old match becomes an alternative. */
export function swapLookMatch(piece: LookPiece, next: SearchResult | null): LookPiece {
  if (next === piece.match) return piece;
  const pool = [...(piece.match ? [piece.match] : []), ...piece.alternatives];
  return { ...piece, match: next, alternatives: pool.filter(item => item !== next) };
}
