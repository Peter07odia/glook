import type { SearchResult } from '../services/search/GoogleSearchService';
import { dedupeMarkets, productColors, productStyles, productSubtype, trendScore } from './catalogDiscovery';

// Text search over the scraped catalog already held in memory for Discover.
// Every meaningful query word must match: a "Catalog" tab with unrelated
// pieces is worse than an honest empty tab.

type Department = 'women' | 'men';
export interface CatalogSearchOptions { department?: Department | null; preferCountry?: string; limit?: number }

const STOPWORDS = new Set(['a', 'an', 'and', 'the', 'for', 'with', 'in', 'of', 'to', 'on', 'or', 'by', 'my', 'some']);
const GENDER: Record<string, Department> = {
  women: 'women', womens: 'women', woman: 'women', ladies: 'women', female: 'women',
  men: 'men', mens: 'men', man: 'men', male: 'men',
};
// Shopper words → the words productSubtype() and retailer titles use.
const ALIASES: Record<string, string> = {
  trainer: 'sneaker', trainers: 'sneaker', pants: 'trousers', tee: 't shirt', tees: 't shirt', tshirt: 't shirt',
  jumper: 'sweater', jumpers: 'sweater', hoody: 'hoodie', purse: 'bag', handbag: 'bag',
};

const normalize = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

interface Index { words: Set<string>; compact: string; title: string; titleWords: Set<string>; brandWords: Set<string> }
const indexes = new WeakMap<object, Index>();
function indexOf(p: SearchResult): Index {
  const saved = indexes.get(p);
  if (saved) return saved;
  const title = normalize(p.title || ''), brand = normalize(p.brand || '');
  const all = normalize([p.brand, p.title, productSubtype(p), isSneaker(p) ? 'sneaker' : '', p.catalog?.category, ...productColors(p), ...productStyles(p)].filter(Boolean).join(' '));
  const index = { words: new Set(all.split(' ')), compact: all.replace(/ /g, ''), title, titleWords: new Set(title.split(' ')), brandWords: new Set(brand.split(' ')) };
  indexes.set(p, index);
  return index;
}

// Footwear the scraper left untyped but titled "...Shoes" (Nike lists sneakers this way).
function isSneaker(p: SearchResult): boolean {
  if (p.catalog?.kind !== 'footwear') return false;
  return p.catalog.footwearType === 'sneaker' || (!productSubtype(p) && /\bshoes?\b/i.test(p.title || ''));
}

function variants(token: string): string[] {
  const out = new Set([token]);
  if (ALIASES[token]) out.add(ALIASES[token]);
  if (token.length > 3 && token.endsWith('es')) out.add(token.slice(0, -2));
  if (token.length > 3 && token.endsWith('s')) out.add(token.slice(0, -1));
  return [...out];
}

// Short tokens ("1", "h", "m") must be whole words; longer ones may also match
// across word breaks ("airforce" ↔ "air force") or as a prefix ("jean" ↔ "jeans").
function matches(words: Set<string>, compact: string, variant: string): boolean {
  const parts = variant.split(' ');
  if (parts.length > 1) return parts.every(part => words.has(part));
  return words.has(variant) || (variant.length >= 4 && compact.includes(variant));
}

export function parseCatalogQuery(query: string): { tokens: string[]; department: Department | null } {
  let department: Department | null = null;
  const tokens: string[] = [];
  for (const word of normalize(query).split(' ').filter(Boolean)) {
    if (GENDER[word]) { department = GENDER[word]; continue; }
    if (!STOPWORDS.has(word)) tokens.push(word);
  }
  return { tokens, department };
}

export function searchCatalog(items: SearchResult[], query: string, options: CatalogSearchOptions = {}): SearchResult[] {
  const { tokens, department: asked } = parseCatalogQuery(query);
  if (!tokens.length) return [];
  const department = asked ?? options.department ?? null;
  const phrase = tokens.join(' ');
  const scored: Array<{ p: SearchResult; score: number; order: number; other: boolean }> = [];
  items.forEach((p, order) => {
    // Sneakers are sized unisex in practice, so the other department's pairs
    // stay in (after the shopper's own); everything else follows the department.
    const other = Boolean(department && p.catalog?.department && p.catalog.department !== department);
    if (other && !isSneaker(p)) return;
    const index = indexOf(p);
    let score = 0;
    for (const token of tokens) {
      const options = variants(token);
      if (!options.some(v => matches(index.words, index.compact, v))) return;
      score += options.some(v => matches(index.titleWords, index.title.replace(/ /g, ''), v)) ? 3 : options.some(v => index.brandWords.has(v)) ? 2 : 1;
    }
    if (` ${index.title} `.includes(` ${phrase} `)) score += 10;
    scored.push({ p, score, order, other });
  });
  scored.sort((a, b) => Number(a.other) - Number(b.other) || b.score - a.score || trendScore(b.p) - trendScore(a.p) || a.order - b.order);
  // Dedupe after sorting so each product keeps its best-ranked listing slot.
  // Colour variants share a title; one card per style keeps the tab scannable.
  const styles = new Set<string>();
  return dedupeMarkets(scored.map(s => s.p), options.preferCountry).filter(p => {
    const key = `${normalize(p.brand || '')}|${indexOf(p).title}`;
    if (styles.has(key)) return false;
    styles.add(key);
    return true;
  }).slice(0, options.limit ?? 120);
}

/**
 * Same as searchCatalog, but builds the word index for unseen items a few
 * hundred at a time so the first search over ~11k items never freezes taps.
 */
export async function searchCatalogInSteps(items: SearchResult[], query: string, options: CatalogSearchOptions = {}): Promise<SearchResult[]> {
  for (let i = 0; i < items.length; i++) {
    indexOf(items[i]);
    if (i % 400 === 399) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return searchCatalog(items, query, options);
}

/** The "All" tab: catalog and web alternate, catalog first; the same id is shown once. */
export function mergeSearchSources(catalog: SearchResult[], web: SearchResult[]): SearchResult[] {
  const seen = new Set<string>(), out: SearchResult[] = [];
  const push = (p?: SearchResult) => { if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); } };
  for (let i = 0; i < Math.max(catalog.length, web.length); i++) { push(catalog[i]); push(web[i]); }
  return out;
}
