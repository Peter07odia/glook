export interface StyleSuggestionSearchInput {
  title: string;
  items: string[];
}

const ATTRIBUTE_LABELS = new Set([
  'color',
  'colour',
  'colors',
  'colours',
  'material',
  'materials',
  'fabric',
  'fabrics',
  'silhouette',
  'fit',
  'occasion',
  'occasions',
  'vibe',
  'style',
]);

const cleanSearchPiece = (value: string) =>
  value
    .replace(/^[-•\d\.\s]+/, '')
    .replace(/\([^\)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[,.;]+$/g, '')
    .trim();

const splitValues = (value: string) =>
  value
    .split(/,|\bor\b/i)
    .map(cleanSearchPiece)
    .filter(Boolean);

const unique = (values: string[]) => {
  const seen = new Set<string>();
  return values.filter(value => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const buildStyleSuggestionSearchQueries = (
  suggestion: StyleSuggestionSearchInput
): string[] => {
  const productTerms: string[] = [];
  const attributeTerms: string[] = [];
  let previousLineWasAttribute = false;

  for (const item of suggestion.items) {
    const cleaned = cleanSearchPiece(item);
    if (!cleaned) continue;

    const labeled = cleaned.match(/^([A-Za-z][A-Za-z /&-]{1,32}):\s*(.+)$/);
    if (!labeled) {
      if (previousLineWasAttribute) {
        attributeTerms.push(cleaned);
      } else {
        productTerms.push(cleaned);
      }
      continue;
    }

    const label = labeled[1].trim().toLowerCase();
    const values = splitValues(labeled[2]);
    if (!values.length) continue;

    previousLineWasAttribute = ATTRIBUTE_LABELS.has(label);
    if (previousLineWasAttribute) {
      attributeTerms.push(...values);
    } else {
      productTerms.push(...values);
    }
  }

  const queries = unique(productTerms)
    .map(cleanSearchPiece)
    .filter(value => value.length > 1);

  if (queries.length) return queries;

  const attributes = unique(attributeTerms).slice(0, 3);
  const fallback = cleanSearchPiece([suggestion.title, ...attributes].filter(Boolean).join(' '));

  return fallback ? [fallback] : [];
};
