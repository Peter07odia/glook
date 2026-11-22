export type HotspotBbox = { x: number; y: number; w: number; h: number };
export type HotspotKind = 'piece' | 'set';
export type HotspotDetectionSource = {
  imageUrl: string;
  authorization?: {
    expiresAt: number;
    signature: string;
  };
};

export const CURRENT_DETECTOR_VERSION = 5;

export interface Hotspot {
  label: string;
  description: string;
  bbox: HotspotBbox;
  /** Detector v6+: a point (0..1) on the item's own material — where its dot belongs. */
  anchor?: { x: number; y: number };
  confidence: number;
  kind: HotspotKind;
  detectionVersion: number;
  members?: string[];
}

type LegacyHotspot = Omit<Hotspot, 'kind' | 'detectionVersion'> &
  Partial<Pick<Hotspot, 'kind' | 'detectionVersion' | 'members'>>;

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
  necktie: 'tie',
  gilet: 'vest',
  waistcoat: 'vest',
  wristwatch: 'watch',
};

function canonicalizeHotspotLabel(label: string): string {
  const normalized = label.trim().toLowerCase();
  return LABEL_ALIASES[normalized] ?? normalized;
}

export function isReusableDetectionVersion(version: number | null | undefined): boolean {
  return typeof version === 'number' && version >= CURRENT_DETECTOR_VERSION;
}

export function normalizeHotspot(
  raw: LegacyHotspot,
  rowDetectorVersion?: number | null,
): Hotspot {
  const label = canonicalizeHotspotLabel(raw.label);
  const kind: HotspotKind = raw.kind === 'set' || label === 'set' ? 'set' : 'piece';
  const members = kind === 'set' && Array.isArray(raw.members)
    ? raw.members
        .filter((member): member is string => typeof member === 'string' && Boolean(member.trim()))
        .map((member) => canonicalizeHotspotLabel(member))
    : undefined;

  return {
    ...raw,
    label,
    kind,
    members: members?.length ? members : undefined,
    detectionVersion:
      raw.detectionVersion ??
      rowDetectorVersion ??
      1,
  };
}

export function normalizeHotspots(
  hotspots: LegacyHotspot[],
  rowDetectorVersion?: number | null,
): Hotspot[] {
  return hotspots.map((hotspot) => normalizeHotspot(hotspot, rowDetectorVersion));
}
