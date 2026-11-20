export type Bbox = { x: number; y: number; w: number; h: number };
export type DetectedHotspot = {
  label: string;
  bbox: Bbox;
  description: string;
  confidence: number;
  kind: 'piece' | 'set';
  members?: string[];
  detectionVersion: number;
};

// v5: every worn item (layers, ties, shoes), up to 10, adds vest/cardigan/tie/scarf/watch.
export const DETECTOR_VERSION = 5;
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

type RawHotspot = Partial<Omit<DetectedHotspot, 'detectionVersion'>> & {
  label?: unknown;
  bbox?: Partial<Bbox>;
};

export function normalizeDetectedHotspots(rawHotspots: RawHotspot[]): DetectedHotspot[] {
  const normalized = rawHotspots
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

  const sets = normalized.filter((hotspot) => hotspot.kind === 'set');
  return normalized.filter((hotspot) => (
    hotspot.kind === 'set' ||
    !sets.some((set) => {
      const overlapsSet = overlapRatio(hotspot.bbox, set.bbox) >= 0.5;
      const memberLabels = set.members ?? [];
      return overlapsSet && (memberLabels.length === 0 || memberLabels.includes(hotspot.label));
    })
  ));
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
