import type { SearchResult } from '../services/search/GoogleSearchService';
import type { DiscoverCategory } from '../services/discoverFeedService';

/** All visible tabs browse the current sourced catalog. */
export function getVisibleDiscoverTabs(categories: DiscoverCategory[]): Array<DiscoverCategory | 'new arrivals' | 'accessories'> {
  return ['new arrivals', 'accessories', ...categories.filter(category => category === 'trending' || category === 'shoes'), ...categories.filter(category => !['for you','trending','shoes'].includes(category))];
}

export function getDiscoverTabLabel(category: string): string {
  return category === 'new arrivals' ? 'for you' : category === 'shoes' ? 'footwear' : category;
}

/** Use item identity/category, never styling copy such as "pair with sneakers". */
export function isFootwearProduct(product: Pick<SearchResult, 'title' | 'url' | 'plannerCategoryHint' | 'catalog'>): boolean {
  if (product.catalog?.kind === 'clothing') return false;
  if (product.catalog?.kind === 'footwear' || product.catalog?.category === 'footwear') return true;
  if (/^(footwear|shoes)$/i.test(product.plannerCategoryHint || '')) return true;
  const identity = `${product.title} ${product.url || ''}`.replace(/[_%+]/g, ' ');
  return /\b(?:shoes?|sneakers?|trainers?|loafers?|pumps?|sandals?|mules?|heels?|slippers?|clogs?|espadrilles?|ballerinas?|boots?(?![-\s]?cut)|cloudnova|cloudmonster|cloudrunner|cloudsurfer|cloudtilt|cloudswift)\b/i.test(identity);
}
