import type { Hotspot, HotspotBbox } from './hotspotModel';

export type SelectionComposition = 'single_piece' | 'detected_set' | 'custom_outfit';
export type GarmentSourceType = 'search' | 'discover' | 'user_upload';

export interface GarmentSelection {
  mode: 'hotspot' | 'custom_crop';
  bbox: HotspotBbox;
  detectionVersion?: number;
}

export interface GarmentPreparationRequest {
  sourceImageUrl: string;
  sourceTitle: string;
  sourceType: GarmentSourceType;
  composition: SelectionComposition;
  label: string;
  members?: string[];
  selection?: GarmentSelection;
  fashionItemId?: string;
}

export interface PreparedGarmentAsset {
  originalImageUrl: string;
  selectedCropUrl?: string;
  flatLayUrl: string;
  composition: SelectionComposition;
  label: string;
  members?: string[];
  selection?: GarmentSelection;
  metadata?: Record<string, unknown> | null;
}

export interface FlatLayConversionPayload {
  fashionItemId?: string;
  originalImageUrl: string;
  itemKind: 'piece' | 'outfit_set';
  members?: string[];
  selection?: {
    mode: GarmentSelection['mode'];
    bbox: HotspotBbox;
    label: string;
    composition: SelectionComposition;
    detectionVersion?: number;
  };
}

const MIN_SELECTION_RATIO = 0.05;

export function isValidSelectionBbox(bbox: HotspotBbox): boolean {
  const values = [bbox.x, bbox.y, bbox.w, bbox.h];
  return values.every(Number.isFinite)
    && bbox.x >= 0
    && bbox.y >= 0
    && bbox.w >= MIN_SELECTION_RATIO
    && bbox.h >= MIN_SELECTION_RATIO
    && bbox.x + bbox.w <= 1
    && bbox.y + bbox.h <= 1;
}

export function buildHotspotPreparationRequest(
  sourceImageUrl: string,
  sourceTitle: string,
  hotspot: Hotspot,
): GarmentPreparationRequest {
  return {
    sourceImageUrl,
    sourceTitle,
    sourceType: 'discover',
    composition: hotspot.kind === 'set' ? 'detected_set' : 'single_piece',
    label: hotspot.label,
    members: hotspot.members,
    selection: {
      mode: 'hotspot',
      bbox: hotspot.bbox,
      detectionVersion: hotspot.detectionVersion,
    },
  };
}

export function buildCustomCropPreparationRequest(
  sourceImageUrl: string,
  sourceTitle: string,
  bbox: HotspotBbox,
): GarmentPreparationRequest {
  if (!isValidSelectionBbox(bbox)) {
    throw new Error('Choose a larger selection fully inside the image.');
  }

  return {
    sourceImageUrl,
    sourceTitle,
    sourceType: 'discover',
    composition: 'custom_outfit',
    label: 'Custom Outfit',
    selection: {
      mode: 'custom_crop',
      bbox,
    },
  };
}

export function buildFullImagePreparationRequest({
  sourceImageUrl,
  sourceTitle,
  sourceType,
  label,
  composition = 'single_piece',
}: {
  sourceImageUrl: string;
  sourceTitle: string;
  sourceType: Exclude<GarmentSourceType, 'discover'>;
  label: string;
  composition?: SelectionComposition;
}): GarmentPreparationRequest {
  return {
    sourceImageUrl,
    sourceTitle,
    sourceType,
    composition,
    label,
  };
}

export function toFlatLayConversionPayload(
  request: GarmentPreparationRequest,
): FlatLayConversionPayload {
  return {
    fashionItemId: request.fashionItemId,
    originalImageUrl: request.sourceImageUrl,
    itemKind: request.composition === 'single_piece' ? 'piece' : 'outfit_set',
    members: request.members,
    selection: request.selection
      ? {
          mode: request.selection.mode,
          bbox: request.selection.bbox,
          label: request.label,
          composition: request.composition,
          detectionVersion: request.selection.detectionVersion,
        }
      : undefined,
  };
}

export function getPreparedSelectionPreviewUrl(
  flatLayMetadata: Record<string, unknown> | null | undefined,
  fallbackImageUrl: string,
): string {
  const selectedCropUrl = flatLayMetadata?.selected_crop_url;
  return typeof selectedCropUrl === 'string' && selectedCropUrl.length > 0
    ? selectedCropUrl
    : fallbackImageUrl;
}
