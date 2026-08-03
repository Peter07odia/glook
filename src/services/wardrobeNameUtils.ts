/**
 * Wardrobe item naming hygiene.
 * Web titles and photo filenames make terrible garment names — the AI stylist
 * reads names verbatim, so junk in the name means junk in every outfit plan.
 */

import type { VisionAnalysisResult } from '../types/vision';

const SITE_SUFFIX = /\s*[|–—]\s*[^|–—]*$/;
const SEPARATORS = /\s+[|–—]\s+|\s+- \s*/;
const MAX_LEN = 60;

function toTitleCase(s: string): string {
  return s.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * Deterministic cleanup of a web search title: take the first segment before
 * any | – — separator, strip a trailing "- SITE" suffix, de-shout ALL CAPS,
 * and cap length at a word boundary.
 */
export function cleanSearchTitle(title: string): string {
  let t = title.trim();

  // Strip trademark glyphs early so they don't end up embedded in the name
  t = t.replace(/[®™]/g, '').trim();

  // First segment (scanning left to right) that is long enough to be a real
  // name ("Sale | Black Dress for Women | SiteName" -> "Black Dress for Women").
  // Falls back to stripping a trailing "- SITE" suffix when no segment qualifies.
  const segments = t.split(SEPARATORS).map(s => s.trim()).filter(Boolean);
  const chosen = segments.find(s => s.length >= 8);
  if (chosen) t = chosen;
  else t = t.replace(SITE_SUFFIX, '').trim();

  // De-shout: if >60% of letters are uppercase, title-case it
  const letters = t.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 3) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.6) t = toTitleCase(t);
  }

  // Cap length at a word boundary
  if (t.length > MAX_LEN) {
    t = t.slice(0, MAX_LEN + 1);
    const lastSpace = t.lastIndexOf(' ');
    if (lastSpace > 20) t = t.slice(0, lastSpace);
    t = t.trim();
  }

  return t;
}

/**
 * Heuristic: is this name unusable as a garment name?
 * Filenames, UUID fragments, multi-category SEO listings, shouting titles.
 */
export function looksLikeJunkName(name: string): boolean {
  const n = name.trim();
  if (!n) return true;

  // Filename patterns: IMG_/DSC prefixes, image extensions, long hex/uuid runs
  if (/^(img|dsc|pxl|photo|screenshot|image)[\s_-]/i.test(n)) return true;
  if (/\.(jpe?g|png|heic|webp)$/i.test(n)) return true;
  if (/[0-9a-f]{8}[-_][0-9a-f]{4}/i.test(n)) return true;
  if (/\d{4}-\d{2}-\d{2}[\s_]\d{2}[.:]\d{2}/.test(n)) return true;

  // SEO/category-page titles: a colon-or-comma list of garment words, or
  // pipe-separated segments, or registered-trademark site names
  const categoryWords = (n.toLowerCase().match(/\b(jackets|pants|skirts|bags|handbags|shoes|dresses|tops|jeans|accessories)\b/g) || []).length;
  if (categoryWords >= 2) return true;
  if (n.includes('|')) return true;

  // Shouting with no lowercase at all and 3+ words
  const letters = n.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 8 && !/[a-z]/.test(n) && n.split(/\s+/).length >= 3) return true;

  // Placeholder/default names from upload or generation flows
  if (/^(untitled|new item|image|item|fashion item|my fashion item|uploaded fashion item|user uploaded fashion item)\s*\d*$/i.test(n)) return true;

  return false;
}

/**
 * Build a clean display name from a Gemini vision analysis:
 * "Pink Mini Bag", "Beige Dior T-Shirt". Returns null when the analysis
 * lacks a category (caller keeps the existing name).
 */
export function buildItemDisplayName(
  analysis: VisionAnalysisResult,
  brand?: string | null
): string | null {
  const garment = analysis.subCategory || analysis.category;
  if (!garment) return null;

  const parts: string[] = [];
  if (analysis.colors?.primary) parts.push(analysis.colors.primary);
  if (brand) parts.push(brand);
  if (analysis.fitType && !/^(regular|standard)$/i.test(analysis.fitType)) {
    parts.push(analysis.fitType);
  }
  const primaryMaterial = analysis.materials?.[0]?.trim();
  if (primaryMaterial && !garment.toLowerCase().includes(primaryMaterial.toLowerCase())) {
    parts.push(primaryMaterial);
  }
  parts.push(garment);

  return toTitleCase(parts.join(' ').replace(/\s+/g, ' ').trim());
}

const UNKNOWN_BRAND_VALUES = new Set([
  'unknown',
  'unknown brand',
  'fashion item',
  'unbranded',
  'none',
  'n/a',
]);

export const MIN_VISIBLE_BRAND_CONFIDENCE = 0.75;

/**
 * Accept a brand only when vision found visible label/logo text with enough
 * confidence. A garment's overall aesthetic is never evidence of its brand.
 */
export function getConfidentVisibleBrand(
  analysis: VisionAnalysisResult,
): string | null {
  const candidate = analysis.brandHints
    ?.map(value => value.trim())
    .find(value => (
      value.length >= 2
      && value.length <= 60
      && !UNKNOWN_BRAND_VALUES.has(value.toLowerCase())
    ));
  const confidence = Number(analysis.brandConfidence);
  const hasVisibleEvidence = analysis.brandEvidence === 'label'
    || analysis.brandEvidence === 'logo'
    || analysis.brandEvidence === 'printed_text';

  if (!candidate || !hasVisibleEvidence || !Number.isFinite(confidence)) return null;
  return confidence >= MIN_VISIBLE_BRAND_CONFIDENCE ? candidate : null;
}
