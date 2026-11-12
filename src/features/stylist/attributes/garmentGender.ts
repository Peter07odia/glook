/** Gender implied by garment type alone. Dependency-free so services can import it. */
const FEMALE_GARMENT =
  /\bdress(es)?\b(?![- ]?(shirt|trouser|pant|shoe|belt|sock|watch|boot))|\bgown\b|\bskirt\b|\bblouse\b|\bheel(s|ed)?\b|\bpumps?\b|\bbra\b|bralette|camisole/;
const MALE_GARMENT = /\bnecktie\b|\bbow tie\b|\btie\b(?![- ]?(dye|front|waist))|\bboxers?\b|tuxedo|\bmen'?s briefs\b/;

export function impliedGenderFromGarment(text: string): 'male' | 'female' | null {
  const value = text.toLowerCase();
  const female = FEMALE_GARMENT.test(value);
  const male = MALE_GARMENT.test(value);
  if (female === male) return null;
  return female ? 'female' : 'male';
}
