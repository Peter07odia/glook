export interface HotspotCapabilities {
  selectable: boolean;
  tryOnSupported: boolean;
  shopSimilarSupported: boolean;
}

const TRY_ON_SUPPORTED_LABELS = new Set([
  'set',
  'top',
  'shirt',
  't-shirt',
  'blouse',
  'sweater',
  'blazer',
  'jacket',
  'coat',
  'dress',
  'pants',
  'jeans',
  'trousers',
  'shorts',
  'skirt',
]);

const SHOP_ONLY_LABELS = new Set([
  'shoes',
  'boots',
  'sneakers',
  'sandals',
  'bag',
  'handbag',
  'hat',
  'accessory',
  'belt',
  'sunglasses',
  'jewelry',
]);

export function getHotspotCapabilities(label: string | null | undefined): HotspotCapabilities {
  const normalizedLabel = label?.trim().toLowerCase() ?? '';

  if (TRY_ON_SUPPORTED_LABELS.has(normalizedLabel)) {
    return {
      selectable: true,
      tryOnSupported: true,
      shopSimilarSupported: true,
    };
  }

  if (SHOP_ONLY_LABELS.has(normalizedLabel)) {
    return {
      selectable: true,
      tryOnSupported: false,
      shopSimilarSupported: true,
    };
  }

  return {
    selectable: false,
    tryOnSupported: false,
    shopSimilarSupported: false,
  };
}

export function filterSelectableHotspots<T extends { label?: string | null }>(
  hotspots: T[],
): T[] {
  return hotspots.filter(hotspot => getHotspotCapabilities(hotspot.label).selectable);
}
