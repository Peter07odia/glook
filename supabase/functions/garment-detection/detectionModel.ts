export type Bbox = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
export type DetectedHotspot = {
  label: string;
  bbox: Bbox;
  /** A point on the item's own visible material (0..1), where the dot belongs. */
  anchor?: Point;
  description: string;
  confidence: number;
  kind: 'piece' | 'set';
  members?: string[];
  detectionVersion: number;
};

// v5: every worn item (layers, ties, shoes), up to 10, adds vest/cardigan/tie/scarf/watch.
// v6: Gemini-native box_2d [ymin,xmin,ymax,xmax] 0-1000 + an on-item point; drops full-frame boxes.
// v7: a pair (shoes, socks, gloves, earrings) is one hotspot.
export const DETECTOR_VERSION = 7;
/** A box covering (almost) the whole photo locates nothing. */
const MAX_BOX_AREA = 0.9;
const CONFIDENCE_FLOOR = 0.4;
const MAX_HOTSPOTS_PER_IMAGE = 10;
const ACCESSORY_REFINEMENT_LABELS = new Set([
  'accessory',
  'belt',
  'hat',
  'jewelry',
  'sunglasses',
  'tie',
  'scarf',
  'watch',
]);

const LABEL_ALIASES: Record<string, string> = {
  loafer: 'shoes',
  loafers: 'shoes',
  flat: 'shoes',
  flats: 'shoes',
  pump: 'shoes',
  pumps: 'shoes',
  heel: 'shoes',
  heels: 'shoes',
  purse: 'bag',
  purses: 'bag',
  tote: 'bag',
  totes: 'bag',
  handbag: 'bag',
  handbags: 'bag',
  tee: 't-shirt',
  tees: 't-shirt',
  tshirt: 't-shirt',
  tshirts: 't-shirt',
  't shirt': 't-shirt',
  't shirts': 't-shirt',
  trouser: 'trousers',
  pant: 'pants',
  jean: 'jeans',
  sneaker: 'sneakers',
  boot: 'boots',
  sandal: 'sandals',
  necktie: 'tie',
  'bow tie': 'tie',
  bowtie: 'tie',
  gilet: 'vest',
  waistcoat: 'vest',
  cardigans: 'cardigan',
  wristwatch: 'watch',
};

export function canonicalizeDetectorLabel(label: string): string {
  const normalized = label.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return LABEL_ALIASES[normalized] ?? normalized;
}

export function overlapRatio(piece: Bbox, container: Bbox): number {
  const left = Math.max(piece.x, container.x);
  const top = Math.max(piece.y, container.y);
  const right = Math.min(piece.x + piece.w, container.x + container.w);
  const bottom = Math.min(piece.y + piece.h, container.y + container.h);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const pieceArea = piece.w * piece.h;
  return pieceArea > 0 ? intersection / pieceArea : 0;
}

type RawHotspot = Partial<Omit<DetectedHotspot, 'detectionVersion' | 'anchor'>> & {
  label?: unknown;
  bbox?: Partial<Bbox>;
  /** Gemini's native box: [ymin, xmin, ymax, xmax] on a 0-1000 grid. */
  box_2d?: unknown;
  /** Gemini's native point: [y, x] on a 0-1000 grid. */
  point?: unknown;
  anchor?: unknown;
};

const isGrid = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((n) => typeof n === 'number' && Number.isFinite(n));

/** box_2d [ymin, xmin, ymax, xmax] (0-1000) → normalized {x, y, w, h}. */
export function boxFromGrid(box: unknown): Bbox | undefined {
  if (!isGrid(box) || box.length !== 4) return undefined;
  const [y0, x0, y1, x1] = box.map((n) => Math.max(0, Math.min(1000, n)) / 1000);
  if (x1 <= x0 || y1 <= y0) return undefined;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** point [y, x] (0-1000) → normalized {x, y}. */
export function pointFromGrid(point: unknown): Point | undefined {
  if (!isGrid(point) || point.length !== 2) return undefined;
  const [y, x] = point.map((n) => Math.max(0, Math.min(1000, n)) / 1000);
  return { x, y };
}

const inside = (p: Point, b: Bbox) =>
  p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

export function normalizeDetectedHotspots(rawHotspots: RawHotspot[]): DetectedHotspot[] {
  const normalized = rawHotspots
    // Prefer Gemini's native grid output; legacy {x,y,w,h} still accepted.
    .map((raw) => {
      const gridBox = boxFromGrid(raw?.box_2d);
      const bbox = gridBox ?? raw?.bbox;
      const point = pointFromGrid(raw?.point)
        ?? (raw?.anchor && typeof raw.anchor === 'object' ? raw.anchor as Point : undefined);
      return { ...raw, bbox, anchor: point } as RawHotspot & { anchor?: Point };
    })
    // A near full-frame box locates nothing unless the model also pointed at the item.
    .filter((raw) => !raw.bbox || raw.anchor || (raw.bbox.w ?? 0) * (raw.bbox.h ?? 0) < MAX_BOX_AREA)
    .filter((raw): raw is RawHotspot & { label: string; bbox: Bbox } => (
      typeof raw?.label === 'string' &&
      Boolean(raw.bbox) &&
      Number.isFinite(raw.bbox?.x) &&
      Number.isFinite(raw.bbox?.y) &&
      Number.isFinite(raw.bbox?.w) &&
      Number.isFinite(raw.bbox?.h) &&
      (raw.bbox?.x ?? -1) >= 0 &&
      (raw.bbox?.y ?? -1) >= 0 &&
      (raw.bbox?.w ?? 0) > 0 &&
      (raw.bbox?.h ?? 0) > 0 &&
      (raw.bbox?.x ?? 1) + (raw.bbox?.w ?? 1) <= 1.001 &&
      (raw.bbox?.y ?? 1) + (raw.bbox?.h ?? 1) <= 1.001 &&
      (raw.confidence ?? 1) >= CONFIDENCE_FLOOR
    ))
    .slice(0, MAX_HOTSPOTS_PER_IMAGE)
    .map((raw) => {
      const rawLabel = canonicalizeDetectorLabel(raw.label);
      const kind = raw.kind === 'set' || rawLabel === 'set' ? 'set' as const : 'piece' as const;
      return {
        label: kind === 'set' ? 'set' : rawLabel,
        description:
          typeof raw.description === 'string' && raw.description.trim()
            ? raw.description.trim()
            : rawLabel,
        bbox: {
          x: Math.max(0, Math.min(1, raw.bbox.x)),
          y: Math.max(0, Math.min(1, raw.bbox.y)),
          w: Math.max(0, Math.min(1, raw.bbox.w)),
          h: Math.max(0, Math.min(1, raw.bbox.h)),
        },
        // Keep the point only when it lies on the item's own box.
        ...((raw as { anchor?: Point }).anchor && inside((raw as { anchor: Point }).anchor, raw.bbox)
          ? { anchor: (raw as { anchor: Point }).anchor } : {}),
        confidence: raw.confidence ?? 1,
        kind,
        members: kind === 'set' && Array.isArray(raw.members)
          ? raw.members
              .filter((member): member is string => typeof member === 'string' && Boolean(member.trim()))
              .map(canonicalizeDetectorLabel)
          : undefined,
        detectionVersion: DETECTOR_VERSION,
      };
    });

  const merged = mergePairedItems(normalized);
  const sets = merged.filter((hotspot) => hotspot.kind === 'set');
  return merged.filter((hotspot) => (
    hotspot.kind === 'set' ||
    !sets.some((set) => {
      const overlapsSet = overlapRatio(hotspot.bbox, set.bbox) >= 0.5;
      const memberLabels = set.members ?? [];
      return overlapsSet && (memberLabels.length === 0 || memberLabels.includes(hotspot.label));
    })
  ));
}

const FOOTWEAR_LABELS = new Set(['shoes', 'boots', 'sneakers', 'sandals']);
const PAIRED_ACCESSORY = /\b(socks?|tights|gloves?|earrings?|mittens?)\b/i;

/** Which pair an item belongs to, or null when it is not worn in pairs. */
function pairKey(hotspot: DetectedHotspot): string | null {
  if (hotspot.kind !== 'piece') return null;
  if (FOOTWEAR_LABELS.has(hotspot.label)) return 'footwear';
  const word = hotspot.description.match(PAIRED_ACCESSORY)?.[1]?.toLowerCase().replace(/s$/, '');
  return word ? `pair:${word}` : null;
}

/**
 * The left and right of a pair (shoes, socks, gloves, earrings) become one
 * hotspot whose box spans both. The first entry keeps its label, description
 * and on-item point; the result stays where the first entry was in the list.
 */
export function mergePairedItems(hotspots: DetectedHotspot[]): DetectedHotspot[] {
  const firstByKey = new Map<string, number>();
  const out: DetectedHotspot[] = [];
  for (const hotspot of hotspots) {
    const key = pairKey(hotspot);
    const at = key ? firstByKey.get(key) : undefined;
    if (key && at === undefined) firstByKey.set(key, out.length);
    if (at === undefined) { out.push(hotspot); continue; }
    const a = out[at].bbox, b = hotspot.bbox;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    out[at] = {
      ...out[at],
      bbox: { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y },
      confidence: Math.max(out[at].confidence, hotspot.confidence),
    };
  }
  return out;
}

export function mergeSetValidationResults(
  initial: DetectedHotspot[],
  validation: DetectedHotspot[],
): DetectedHotspot[] {
  if (!initial.some((hotspot) => hotspot.kind === 'set')) return initial;
  return [
    ...validation,
    ...initial.filter((hotspot) => hotspot.kind !== 'set'),
  ].slice(0, MAX_HOTSPOTS_PER_IMAGE);
}

export function getAccessoryRefinementCandidates(
  hotspots: DetectedHotspot[],
): DetectedHotspot[] {
  return hotspots.filter((hotspot) => ACCESSORY_REFINEMENT_LABELS.has(hotspot.label));
}

export function mergeAccessoryRefinementResults(
  initial: DetectedHotspot[],
  refinement: DetectedHotspot[],
): DetectedHotspot[] {
  const refinementsByLabel = new Map<string, DetectedHotspot[]>();
  for (const hotspot of refinement) {
    const queue = refinementsByLabel.get(hotspot.label) ?? [];
    queue.push(hotspot);
    refinementsByLabel.set(hotspot.label, queue);
  }

  return initial.map((hotspot) => {
    if (!ACCESSORY_REFINEMENT_LABELS.has(hotspot.label)) return hotspot;
    const refined = refinementsByLabel.get(hotspot.label)?.shift();
    if (!refined) return hotspot;
    return {
      ...hotspot,
      bbox: refined.bbox,
      anchor: refined.anchor,
      confidence: refined.confidence,
      detectionVersion: DETECTOR_VERSION,
    };
  });
}

const POSE_MAX_CHARS = 300;
const POSE_FORBIDDEN = /\b(wear(?:s|ing)?|shirt|t-shirt|jacket|coat|cardigan|vest|sweater|dress|skirt|jeans|trousers|pants|shoes|sneakers|boots|hat|cap|sunglasses|tie|bag)\b/i;

/**
 * A pose instruction for the try-on generator. Rejects anything that names
 * clothing or identity, which would fight the outfit or identity lock.
 */
export function normalizePoseInstruction(raw: unknown): string | null {
  const pose = (raw && typeof raw === 'object' ? (raw as { pose?: unknown }).pose : null);
  if (typeof pose !== 'string') return null;
  const text = pose.replace(/\s+/g, ' ').trim();
  if (text.length < 20 || POSE_FORBIDDEN.test(text)) return null;
  return text.length > POSE_MAX_CHARS ? `${text.slice(0, POSE_MAX_CHARS - 1).replace(/\s+\S*$/, '')}.` : text;
}
