import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import { wardrobeItemCategory } from '../features/chat/categoryInference';
import { validateOutfit } from '../features/chat/outfitValidator';
import type {
  OutfitItem,
  PlannedOutfit,
  WardrobeCategory,
  WardrobePlanningItem,
  WeeklyPlanDraftDay,
} from '../features/planner/types';

export interface StructuredDayItemRef {
  wardrobeItemId: string;
  category: WardrobeCategory;
}

export interface StructuredDaySelection {
  date: string;
  name: string;
  itemRefs: StructuredDayItemRef[];
  rationale?: string;
  weatherNote?: string;
}

export interface RejectedStructuredItem {
  wardrobeItemId: string;
  reason: 'unknown_id' | 'category_mismatch' | 'duplicate_id' | 'duplicate_slot' | 'conflicting_core_slot';
}

const SINGLE_SLOT_CATEGORIES = new Set<WardrobeCategory>([
  'bottoms', 'dresses', 'footwear', 'outfit_set', 'outerwear', 'tops',
]);

function extractStyleMetadata(item: SavedWardrobeItem) {
  const metadata = item.style_attributes?.categorization;
  if (!metadata) return undefined;
  return {
    primaryColor: metadata.colors?.primary,
    secondaryColor: metadata.colors?.secondary,
    materials: metadata.materials,
    patterns: metadata.patterns,
    occasions: metadata.occasions,
    seasons: metadata.seasons,
    styles: metadata.styles,
    fitType: metadata.fitType,
  };
}

export function buildWardrobePlanningCatalog(items: SavedWardrobeItem[]): WardrobePlanningItem[] {
  return items.flatMap(item => {
    const category = wardrobeItemCategory(item);
    if (!category) return [];
    return [{
      wardrobeItemId: item.id,
      name: item.name,
      category,
      image: item.image_url,
      flatLayImage: item.flat_lay_url,
      brand: item.brand,
      ownershipSource: 'owned' as const,
      styleMetadata: extractStyleMetadata(item),
    }];
  });
}

function toOutfitItem(item: WardrobePlanningItem): OutfitItem {
  return {
    id: item.wardrobeItemId,
    wardrobeItemId: item.wardrobeItemId,
    name: item.name,
    brand: item.brand,
    image: item.flatLayImage || item.image,
    source: 'wardrobe',
    category: item.category,
    ownershipSource: 'owned',
    acceptedSuggestion: false,
    styleMetadata: item.styleMetadata,
  };
}

export function validateStructuredDaySelection(
  selection: StructuredDaySelection,
  catalog: WardrobePlanningItem[],
): { draft: WeeklyPlanDraftDay; outfit: PlannedOutfit; rejected: RejectedStructuredItem[] } {
  const byId = new Map(catalog.map(item => [item.wardrobeItemId, item]));
  const seenIds = new Set<string>();
  const seenSlots = new Set<WardrobeCategory>();
  const accepted: OutfitItem[] = [];
  const rejected: RejectedStructuredItem[] = [];

  for (const ref of selection.itemRefs || []) {
    const catalogItem = byId.get(ref.wardrobeItemId);
    if (!catalogItem) {
      rejected.push({ wardrobeItemId: ref.wardrobeItemId, reason: 'unknown_id' });
      continue;
    }
    if (catalogItem.category !== ref.category) {
      rejected.push({ wardrobeItemId: ref.wardrobeItemId, reason: 'category_mismatch' });
      continue;
    }
    if (seenIds.has(ref.wardrobeItemId)) {
      rejected.push({ wardrobeItemId: ref.wardrobeItemId, reason: 'duplicate_id' });
      continue;
    }
    if (SINGLE_SLOT_CATEGORIES.has(ref.category) && seenSlots.has(ref.category)) {
      rejected.push({ wardrobeItemId: ref.wardrobeItemId, reason: 'duplicate_slot' });
      continue;
    }
    const coreCompleteCategories = new Set<WardrobeCategory>(['dresses', 'outfit_set']);
    const separateCoreCategories = new Set<WardrobeCategory>(['tops', 'bottoms']);
    const hasCompleteCore = [...seenSlots].some(category => coreCompleteCategories.has(category));
    const hasSeparateCore = [...seenSlots].some(category => separateCoreCategories.has(category));
    const conflictsWithCompleteCore = (coreCompleteCategories.has(ref.category) && (hasCompleteCore || hasSeparateCore))
      || (hasCompleteCore && separateCoreCategories.has(ref.category));
    if (conflictsWithCompleteCore) {
      rejected.push({ wardrobeItemId: ref.wardrobeItemId, reason: 'conflicting_core_slot' });
      continue;
    }

    seenIds.add(ref.wardrobeItemId);
    seenSlots.add(ref.category);
    accepted.push(toOutfitItem(catalogItem));
  }

  const validation = validateOutfit(accepted);
  const outfit: PlannedOutfit = {
    name: selection.name,
    items: accepted,
    rationale: selection.rationale,
    weatherNote: selection.weatherNote,
    createdAt: Date.now(),
    missingSlots: validation.missingSlots,
    clashWarning: validation.clashWarning || undefined,
    duplicateSlots: validation.duplicateSlots,
  };
  return { draft: { date: selection.date, outfit }, outfit, rejected };
}

export function applyWeeklyRepetitionPolicy(
  days: WeeklyPlanDraftDay[],
  protectedDates: ReadonlySet<string> = new Set(),
): WeeklyPlanDraftDay[] {
  const limitedCategories = new Set<WardrobeCategory>(['tops', 'bottoms', 'dresses', 'outfit_set']);
  const counts = new Map<string, number>();
  const signatures = new Set<string>();

  for (const day of days) {
    if (!protectedDates.has(day.date)) continue;
    const signature = day.outfit.items
      .filter(item => item.category && item.category !== 'accessories')
      .map(item => item.wardrobeItemId || item.id)
      .sort()
      .join('|');
    if (signature) signatures.add(signature);
    for (const item of day.outfit.items) {
      if (!item.category || !limitedCategories.has(item.category)) continue;
      const identity = item.wardrobeItemId || item.id;
      counts.set(identity, (counts.get(identity) || 0) + 1);
    }
  }

  return days.map(day => {
    if (protectedDates.has(day.date)) return day;
    const originalSignature = day.outfit.items
      .filter(item => item.category && item.category !== 'accessories')
      .map(item => item.wardrobeItemId || item.id)
      .sort()
      .join('|');
    const duplicateOutfit = Boolean(originalSignature && signatures.has(originalSignature));
    if (originalSignature) signatures.add(originalSignature);

    let removedForDuplicate = false;
    const items = day.outfit.items.filter(item => {
      const identity = item.wardrobeItemId || item.id;
      if (!item.category || !limitedCategories.has(item.category)) return true;
      const nextCount = (counts.get(identity) || 0) + 1;
      counts.set(identity, nextCount);
      if (nextCount > 2) return false;
      if (duplicateOutfit && !removedForDuplicate && (item.category === 'tops' || item.category === 'dresses' || item.category === 'outfit_set')) {
        removedForDuplicate = true;
        return false;
      }
      return true;
    });
    const validation = validateOutfit(items);
    return {
      ...day,
      outfit: {
        ...day.outfit,
        items,
        missingSlots: validation.missingSlots,
        duplicateSlots: validation.duplicateSlots,
        clashWarning: validation.clashWarning || undefined,
      },
    };
  });
}
