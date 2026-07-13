import { resolveStyleId, formatStyleDNAForPrompt } from '../style/styleOntology';

/**
 * Produces a compact style-DNA context line when the user's message names a
 * known style (by id, label, or alias). Gives Gem concrete silhouette/palette/
 * fabric/footwear guidance instead of guessing what e.g. "quiet luxury" means.
 * Returns null when no style is named.
 */
export function buildStyleDnaContext(userText: string): string | null {
  const id = resolveStyleId(userText);
  return id ? formatStyleDNAForPrompt(id) : null;
}
