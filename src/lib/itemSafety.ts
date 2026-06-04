export type ItemSafetyStatus = 'unchecked' | 'checking' | 'allowed' | 'blocked' | 'review';

export interface TryOnSafetyBlockedItem {
  id: string | null;
  name: string;
  reason: string | null;
}

type SafetyLikeItem = {
  id?: string | null;
  name?: string | null;
  title?: string | null;
  category?: unknown;
  analysisCategory?: unknown;
  analysisSubCategory?: unknown;
  safety_status?: unknown;
  safetyStatus?: unknown;
  safety_reason?: unknown;
  safetyReason?: unknown;
  style_attributes?: {
    ai_analysis?: {
      category?: unknown;
      subCategory?: unknown;
    } | null;
    safety?: {
      status?: unknown;
      reason?: unknown;
    } | null;
  } | null;
};

export function normalizeItemSafetyStatus(status: unknown): ItemSafetyStatus {
  if (typeof status !== 'string') {
    return 'unchecked';
  }

  const normalized = status.trim().toLowerCase();
  if (
    normalized === 'checking' ||
    normalized === 'allowed' ||
    normalized === 'blocked' ||
    normalized === 'review'
  ) {
    return normalized;
  }

  return 'unchecked';
}

function getItemSafetyStatus(item: SafetyLikeItem): ItemSafetyStatus {
  return normalizeItemSafetyStatus(
    item.safety_status ??
      item.safetyStatus ??
      item.style_attributes?.safety?.status,
  );
}

function getItemSafetyReason(item: SafetyLikeItem): string | null {
  const reason =
    item.safety_reason ??
    item.safetyReason ??
    item.style_attributes?.safety?.reason;

  return typeof reason === 'string' && reason.trim() ? reason.trim() : null;
}

export function getBlockedTryOnSafetyItem(
  items: SafetyLikeItem[],
): TryOnSafetyBlockedItem | null {
  const blockedItem = items.find(item => getItemSafetyStatus(item) === 'blocked');
  if (!blockedItem) {
    return null;
  }

  const name =
    (typeof blockedItem.name === 'string' && blockedItem.name.trim()) ||
    (typeof blockedItem.title === 'string' && blockedItem.title.trim()) ||
    'This item';

  return {
    id: blockedItem.id ?? null,
    name,
    reason: getItemSafetyReason(blockedItem),
  };
}

export function getBlockedFlatLaySafetyItem(
  metadata: Record<string, any> | null | undefined,
  name = 'This clothing item',
): TryOnSafetyBlockedItem | null {
  if (!metadata) {
    return null;
  }

  const safety = metadata.safety || {};
  return getBlockedTryOnSafetyItem([{
    name,
    safety_status: metadata.safety_status ?? safety.status,
    safety_reason: metadata.safety_reason ?? safety.reason,
  }]);
}

const UNSUPPORTED_TRY_ON_CATEGORIES = new Set(['swimwear', 'undergarments']);
const UNSUPPORTED_TRY_ON_TERMS =
  /\b(bikini|bra|bralette|lingerie|underwear|undergarment|panties|panty|thong|swimwear|swimsuit|swim trunks?)\b/i;

export function getUnsupportedTryOnGarment(
  item: SafetyLikeItem,
): TryOnSafetyBlockedItem | null {
  const categories = [
    item.analysisCategory,
    item.category,
    item.style_attributes?.ai_analysis?.category,
  ]
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.trim().toLowerCase());

  const description = [
    item.name,
    item.title,
    item.analysisSubCategory,
    item.style_attributes?.ai_analysis?.subCategory,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');

  if (
    !categories.some(category => UNSUPPORTED_TRY_ON_CATEGORIES.has(category)) &&
    !UNSUPPORTED_TRY_ON_TERMS.test(description)
  ) {
    return null;
  }

  const name =
    (typeof item.name === 'string' && item.name.trim()) ||
    (typeof item.title === 'string' && item.title.trim()) ||
    'This clothing item';

  return {
    id: item.id ?? null,
    name,
    reason: 'UNSUPPORTED_TRYON_GARMENT_TYPE',
  };
}
