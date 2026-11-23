import { getProductShopAction } from '../../../components/ui/productPresentation';
import { inferSearchResultGenderSignal } from '../../../lib/personalization';
import type { SearchResult } from '../../../services/search/GoogleSearchService';
import { serpAPISearchService } from '../../../services/search/SerpAPISearchService';
import { wardrobeItemCategory } from '../categoryInference';
import type { JourneyPriority } from './model';

export async function searchShoppingPriority(
  priority: JourneyPriority,
  gender: 'male' | 'female' | null,
  market: 'us' | 'ca',
  signal: AbortSignal,
): Promise<SearchResult[]> {
  const department = gender === 'female' ? "women's" : gender === 'male' ? "men's" : '';
  const query = /\b(?:women|men|unisex)\b/i.test(priority.query)
    ? priority.query
    : [department, priority.query].filter(Boolean).join(' ');
  const { results } = await serpAPISearchService.search(query, 1, 24, { surface: 'guided-shopping', market, signal });

  const products = results.flatMap(item => {
    const price = item.priceNumeric;
    const target = inferSearchResultGenderSignal(item);
    // Market resolves the currency of a bare dollar sign. Skip unsupported
    // currencies and listings whose price could be a range or an installment.
    const money = item.price?.trim().match(/^(?:(CA|C|US)\s*)?\$\s*[\d,]+(?:\.\d{1,2})?$/i);
    const title = item.title
      .replace(/\bdress (?=(?:pants|trousers?|shorts|shirts?|shoes?|sandals?|loafers?|boots?)\b)/gi, '')
      .replace(/\bslacks\b/gi, 'trousers')
      .replace(/\bdresses\b/gi, 'dress');
    const onePieceOrSet = /\b(?:jumpsuits?|rompers?|playsuits?|(?:tops?|shirts?|blouses?|blazers?|trousers)\s+sets?)\b/i.test(title);
    const category = onePieceOrSet ? 'outfit_set' : wardrobeItemCategory({ name: title });
    if (category !== priority.category || item.provider !== 'serpapi' || !item.image || !getProductShopAction(item.url)
      || typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || !money
      || (gender && (target === 'male' || target === 'female') && target !== gender)) return [];
    const currency = money[1] ? (money[1].toUpperCase() === 'US' ? 'USD' : 'CAD') : market === 'ca' ? 'CAD' : 'USD';
    return [{ ...item, price: price.toFixed(2), currency }];
  });
  return products;
}
