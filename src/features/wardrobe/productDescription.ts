/**
 * Decides whether a stored product description is real product copy.
 * Scraped catalogs sometimes store junk in its place; returning null lets
 * callers fall back to the photo analysis description instead of showing it.
 */

/** An unresolved Next.js page-data reference ("$ac"), stored in place of the text. */
const PAGE_DATA_REFERENCE = /^\$[0-9a-z]{1,6}\.?$/i;
/** "<title> from <brand or search>": a placeholder written when an item is saved. */
const SAVE_PLACEHOLDER = /^[^.]{0,200} from [^.]{1,60}$/;
/** Storefront SEO text that describes the shop, not the product. */
const STOREFRONT_BOILERPLATE = /^buy .{1,200} from [^.]{1,60}\.|free (us )?shipping on orders/i;
/** Shorter than this is a label, not a description. */
const MIN_LENGTH = 20;

export function usableProductDescription(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length < MIN_LENGTH) return null;
  if (PAGE_DATA_REFERENCE.test(text) || SAVE_PLACEHOLDER.test(text) || STOREFRONT_BOILERPLATE.test(text)) return null;
  return text;
}
