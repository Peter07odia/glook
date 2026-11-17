import { productColors, productSubtype, trendScore, type CatalogItem } from '../../lib/catalogDiscovery';

export interface SearchLandingChip {
  label: string;
  query: string;
  image?: string;
}

type Department = 'men' | 'women';

interface ChipDefinition {
  label: string;
  query: string;
  subtypes: string[];
  /** Only shown to this department; shown to everyone when the profile has no gender. */
  department?: Department;
}

const CHIP_DEFINITIONS: ChipDefinition[] = [
  { label: 'Sneakers', query: 'Sneakers', subtypes: ['sneaker'] },
  { label: 'Jackets', query: 'Jackets', subtypes: ['jacket', 'blazer'] },
  { label: 'Jeans', query: 'Jeans', subtypes: ['jeans'] },
  { label: 'Dresses', query: 'Dresses', subtypes: ['dress'], department: 'women' },
  { label: 'Shirts', query: 'Shirts', subtypes: ['shirt'], department: 'men' },
  { label: 'Knitwear', query: 'Knitwear', subtypes: ['sweater', 'cardigan'] },
  { label: 'Bags', query: 'Bags', subtypes: ['bag'] },
  { label: 'Boots', query: 'Boots', subtypes: ['boot'] },
  { label: 'Sunglasses', query: 'Sunglasses', subtypes: ['sunglasses'] },
];

export function departmentForGender(gender: string | null | undefined): Department | null {
  if (gender === 'male') return 'men';
  if (gender === 'female') return 'women';
  return null;
}

/**
 * Builds the search-landing category chips. Each chip gets the thumbnail of
 * the strongest-trending catalog product of that type (first one wins ties),
 * restricted to the shopper's department when known. All-white products only
 * win when no coloured option exists. Chips with no matching
 * product keep their label and render without a photo. Single pass over the
 * catalog so it stays cheap on a 10k+ item index.
 */
export function buildSearchLandingChips(
  catalog: CatalogItem[],
  gender: string | null | undefined,
): SearchLandingChip[] {
  const department = departmentForGender(gender);
  const definitions = CHIP_DEFINITIONS.filter(
    definition => !definition.department || !department || definition.department === department,
  );

  const chipBySubtype = new Map<string, number>();
  definitions.forEach((definition, index) => {
    definition.subtypes.forEach(subtype => chipBySubtype.set(subtype, index));
  });

  const best: Array<{ image: string; visible: boolean; score: number } | undefined> = new Array(definitions.length);
  for (const item of catalog) {
    if (!item.image) continue;
    if (department && item.catalog?.department && item.catalog.department !== department) continue;
    const chipIndex = chipBySubtype.get(productSubtype(item));
    if (chipIndex === undefined) continue;
    const score = trendScore(item);
    const visible = isVisibleOnLightThumb(item);
    const current = best[chipIndex];
    const better = !current
      || (visible && !current.visible)
      || (visible === current.visible && score > current.score);
    if (better) best[chipIndex] = { image: item.image, visible, score };
  }

  return definitions.map((definition, index) => ({
    label: definition.label,
    query: definition.query,
    image: best[index]?.image,
  }));
}

/**
 * All-white products (white sneakers on a white studio backdrop) vanish inside
 * the light-grey chip circle, so any coloured option wins the thumbnail slot.
 */
function isVisibleOnLightThumb(item: CatalogItem): boolean {
  const colors = productColors(item);
  return !(colors.length > 0 && colors.every(color => color === 'White'));
}

/** Case-insensitive de-duplication, preserving most-recent-first order. */
export function uniqueRecentSearches(recentSearches: string[], limit = 8): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const query of recentSearches) {
    const trimmed = query.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
    if (unique.length >= limit) break;
  }
  return unique;
}
