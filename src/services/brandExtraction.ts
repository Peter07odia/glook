/**
 * Deterministic brand extraction from item name/description.
 * Search-saved items frequently carry the brand only in the title
 * ("Zara Women's Belted Midi Dress"); nothing else parses it out, so the UI
 * shows "Unknown Brand". This reads it deterministically, no API call.
 */

// Canonical casing on the right. Longest/multi-word brands first so
// "Saint Laurent" wins before any single-token heuristic. Extend as needed.
const KNOWN_BRANDS: string[] = [
  'Saint Laurent', 'Dolce & Gabbana', 'Dolce&Gabbana', 'Ralph Lauren',
  'Calvin Klein', 'Tommy Hilfiger', 'Marc Jacobs', 'Stella McCartney',
  'Bottega Veneta', 'Max Mara', 'Acne Studios',
  'Zara', 'Mango', 'Uniqlo', 'COS', 'H&M', 'SKIMS', 'Nike', 'Adidas',
  'Gucci', 'Prada', 'Dior', 'Chanel', 'Hermes', 'Hermès', 'Versace',
  'Balenciaga', 'Burberry', 'Fendi', 'Celine', 'Céline', 'Loewe',
  "Levi's", 'Levi', 'Gap', 'Everlane', 'Reformation', 'Aritzia',
  'Lululemon', 'Patagonia', 'Carhartt', 'New Balance', 'Puma', 'Converse',
  'Vans', 'Timberland', 'Dr. Martens', 'Birkenstock', 'Ray-Ban',
  'Louis Vuitton', 'Michael Kors', 'Kate Spade', 'Tory Burch',
  'Free People', 'Urban Outfitters', 'American Eagle', 'J.Crew',
  'Banana Republic', 'Ann Taylor', 'Victoria\'s Secret',
  'Abercrombie', 'Hollister', 'Forever 21', 'Shein', 'ASOS', 'Boohoo',
  'Fashion Nova', 'PrettyLittleThing', 'Armani', 'Express',
  'Old Navy', 'Target', 'Walmart', 'Amazon',
  'Massimo Dutti', 'Bershka', 'Pull & Bear', 'Anthropologie', 'Madewell',
];

/** Canonical display name keyed by a normalized lookup token. */
const BRAND_LOOKUP: Array<{ pattern: RegExp; canonical: string }> = KNOWN_BRANDS.map(b => ({
  // Whole-token match, case-insensitive. Escape regex-special chars (& . ').
  pattern: new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
  canonical: b,
}));

function findKnownBrand(text: string): string | null {
  for (const { pattern, canonical } of BRAND_LOOKUP) {
    if (pattern.test(text)) return canonical;
  }
  return null;
}

/**
 * Extract a brand from an item name, then (optionally) its description.
 * Returns canonical casing, or null when nothing confident is found.
 * Only matches against the curated KNOWN_BRANDS list — no speculative
 * proper-noun guessing, to avoid turning "Women" or "Taupe" into a brand.
 */
export function extractBrandFromText(name: string, description?: string): string | null {
  const fromName = findKnownBrand(name || '');
  if (fromName) return fromName;
  if (description) {
    const fromDesc = findKnownBrand(description);
    if (fromDesc) return fromDesc;
  }
  return null;
}
