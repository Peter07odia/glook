import type { SearchResult } from '../../services/search';
import type { Hotspot, HotspotDetectionSource } from '../../services/hotspotModel';

export type InspectorMode =
  | 'look'
  | 'selected'
  | 'expanded'
  | 'similarLoading'
  | 'similarResults'
  | 'selectedMatch';

export interface InspectorState {
  mode: InspectorMode;
  hotspot: Hotspot | null;
  matches: SearchResult[];
  selectedMatch: SearchResult | null;
  similarError: string | null;
}

export const initialInspectorState: InspectorState = {
  mode: 'look',
  hotspot: null,
  matches: [],
  selectedMatch: null,
  similarError: null,
};

export function getInspectorPresentation({
  hasSelection,
  expanded,
}: {
  hasSelection: boolean;
  expanded: boolean;
}) {
  return {
    showExpandControl: hasSelection && !expanded,
    showHotspotOverlay: !expanded,
  };
}

export function buildSimilarResultRows<T>(matches: T[], columns = 2): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < matches.length; index += columns) {
    rows.push(matches.slice(index, index + columns));
  }
  return rows;
}

const DIRECT_TITLE_ALIASES: Record<string, string[]> = {
  set: ['set', 'sets', 'two piece', '2 piece', 'co ord', 'coord'],
  jeans: ['jean', 'jeans'],
  pants: ['pants', 'pant'],
  trousers: ['trousers', 'trouser'],
  top: ['top', 'tops'],
  shirt: ['shirt', 'shirts'],
  blouse: ['blouse', 'blouses'],
  't-shirt': ['t shirt', 't shirts', 'tshirt', 'tshirts', 'tee', 'tees'],
  sweater: ['sweater', 'sweaters'],
  blazer: ['blazer', 'blazers'],
  jacket: ['jacket', 'jackets'],
  coat: ['coat', 'coats'],
  dress: ['dress', 'dresses'],
  shorts: ['shorts', 'short'],
  skirt: ['skirt', 'skirts'],
  shoes: ['shoe', 'shoes', 'loafer', 'loafers', 'flat', 'flats', 'pump', 'pumps', 'heel', 'heels'],
  boots: ['boot', 'boots'],
  sneakers: ['sneaker', 'sneakers'],
  sandals: ['sandal', 'sandals'],
  bag: ['bag', 'bags', 'handbag', 'handbags', 'tote', 'totes'],
  handbag: ['bag', 'bags', 'handbag', 'handbags', 'tote', 'totes'],
  hat: ['hat', 'hats'],
  accessory: ['accessory', 'accessories'],
  belt: ['belt', 'belts'],
  sunglasses: ['sunglasses'],
  jewelry: ['jewelry', 'jewellery'],
};
const RELATED_TITLE_ALIASES: Record<string, string[]> = {
  jeans: ['denim'],
  pants: ['trousers', 'trouser', 'slacks'],
  trousers: ['pants', 'pant', 'slacks'],
  top: ['shirt', 'shirts', 'blouse', 'blouses', 't shirt', 't shirts', 'tshirt', 'tshirts', 'tee', 'tees'],
  shirt: ['top', 'tops', 'blouse', 'blouses', 't shirt', 't shirts', 'tshirt', 'tshirts', 'tee', 'tees'],
  blouse: ['top', 'tops', 'shirt', 'shirts', 't shirt', 't shirts', 'tshirt', 'tshirts', 'tee', 'tees'],
  't-shirt': ['top', 'tops', 'shirt', 'shirts', 'blouse', 'blouses'],
};

function normalizeTitleTerms(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function titleIncludesAlias(normalizedTitle: string, alias: string): boolean {
  const normalizedAlias = normalizeTitleTerms(alias);
  return Boolean(normalizedAlias) && ` ${normalizedTitle} `.includes(` ${normalizedAlias} `);
}

function getTitleMatchScore(hotspot: Hotspot, normalizedTitle: string): number {
  const label = hotspot.label.trim().toLowerCase();
  const directAliases = DIRECT_TITLE_ALIASES[label] ?? [label, `${label}s`];
  if (directAliases.some((alias) => titleIncludesAlias(normalizedTitle, alias))) {
    return 2;
  }
  if (RELATED_TITLE_ALIASES[label]?.some((alias) => titleIncludesAlias(normalizedTitle, alias))) {
    return 1;
  }
  return 0;
}

export function selectInitialHotspot(hotspots: Hotspot[], productTitle: string): Hotspot | null {
  if (hotspots.length === 0) return null;

  const normalizedTitle = normalizeTitleTerms(productTitle);
  const setHotspot = hotspots.find((hotspot) => hotspot.kind === 'set' || hotspot.label === 'set');
  if (
    setHotspot &&
    DIRECT_TITLE_ALIASES.set.some((alias) => titleIncludesAlias(normalizedTitle, alias))
  ) {
    return setHotspot;
  }

  let titleMatch: Hotspot | undefined;
  let bestScore = 0;
  for (const hotspot of hotspots) {
    const score = getTitleMatchScore(hotspot, normalizedTitle);
    if (score > bestScore) {
      titleMatch = hotspot;
      bestScore = score;
    }
  }

  return titleMatch ?? setHotspot ?? hotspots[0];
}

export function shouldEnableHotspotInspection({
  source,
  brand,
  price,
  image,
}: {
  source?: string | null;
  brand?: string | null;
  price?: string | null;
  image?: string | null;
}): boolean {
  if (source === 'google_images') return true;
  if (source === 'google_shopping' || source === 'amazon') return false;
  return Boolean(image) && !brand && !price;
}

export function selectHotspotDetectionSource(
  displayImage: string | undefined,
  authorizedSource?: HotspotDetectionSource | null,
): HotspotDetectionSource | undefined {
  if (!displayImage) return undefined;
  if (authorizedSource?.imageUrl === displayImage) return authorizedSource;
  return { imageUrl: displayImage };
}

/** @deprecated Exact-image detection no longer permits a distinct overlay source. */
export function selectHotspotDetectionImage(displayImage: string | undefined): string | undefined {
  return displayImage;
}

export type InspectorAction =
  | { type: 'select'; hotspot: Hotspot }
  | { type: 'clear' }
  | { type: 'expand' }
  | { type: 'closeExpanded' }
  | { type: 'similarLoading' }
  | { type: 'similarResults'; matches: SearchResult[] }
  | { type: 'similarError'; error: string }
  | { type: 'selectMatch'; match: SearchResult }
  | { type: 'backToSelection' };

export function inspectorReducer(state: InspectorState, action: InspectorAction): InspectorState {
  switch (action.type) {
    case 'select':
      return { ...initialInspectorState, mode: 'selected', hotspot: action.hotspot };
    case 'clear':
      return initialInspectorState;
    case 'expand':
      return state.hotspot ? { ...state, mode: 'expanded' } : state;
    case 'closeExpanded':
      return state.hotspot ? { ...state, mode: 'selected' } : initialInspectorState;
    case 'similarLoading':
      return state.hotspot
        ? { ...state, mode: 'similarLoading', matches: [], selectedMatch: null, similarError: null }
        : state;
    case 'similarResults':
      return state.hotspot
        ? { ...state, mode: 'similarResults', matches: action.matches, similarError: null }
        : state;
    case 'similarError':
      return state.hotspot
        ? { ...state, mode: 'similarResults', matches: [], similarError: action.error }
        : state;
    case 'selectMatch':
      return state.hotspot ? { ...state, mode: 'selectedMatch', selectedMatch: action.match } : state;
    case 'backToSelection':
      return state.hotspot
        ? { ...state, mode: 'selected', selectedMatch: null, matches: [], similarError: null }
        : initialInspectorState;
    default:
      return state;
  }
}
