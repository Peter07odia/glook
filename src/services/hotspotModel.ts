export type HotspotBbox = { x: number; y: number; w: number; h: number };
export type HotspotKind = 'piece' | 'set';

export const CURRENT_DETECTOR_VERSION = 2;

export interface Hotspot {
  label: string;
  description: string;
  bbox: HotspotBbox;
  confidence: number;
  kind: HotspotKind;
  detectionVersion: number;
  members?: string[];
}

type LegacyHotspot = Omit<Hotspot, 'kind' | 'detectionVersion'> &
  Partial<Pick<Hotspot, 'kind' | 'detectionVersion' | 'members'>>;

export function isReusableDetectionVersion(version: number | null | undefined): boolean {
  return typeof version === 'number' && version >= CURRENT_DETECTOR_VERSION;
}

export function normalizeHotspot(
  raw: LegacyHotspot,
  rowDetectorVersion?: number | null,
): Hotspot {
  const label = raw.label.trim().toLowerCase();
  const kind: HotspotKind = raw.kind === 'set' || label === 'set' ? 'set' : 'piece';
  const members = kind === 'set' && Array.isArray(raw.members)
    ? raw.members
        .filter((member): member is string => typeof member === 'string' && Boolean(member.trim()))
        .map((member) => member.trim().toLowerCase())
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
