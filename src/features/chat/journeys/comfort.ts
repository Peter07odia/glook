/** Enforce explicit, source-verifiable avoidances; unknown construction is never promised. */
export function matchesComfort(name: string, category: string, comfort: string, coverage?: string): boolean {
  const text = comfort.toLowerCase();
  const core = ['tops', 'bottoms', 'dresses', 'outfit_set', 'trousers', 'jeans', 'skirts', 'jumpsuits', 'sets'].includes(category);
  const avoidTight = /no tight|avoid tight|not tight|no fitted|avoid fitted|relaxed fits|roomy fits/.test(text);
  const topsOnly = /(?:tight|fitted) tops?/.test(text);
  if (avoidTight && (!topsOnly || category === 'tops') && /\b(bodycon|skinny|slim[- ]fit|fitted|corset|bustier)\b/i.test(name)) return false;
  if (/no heels|avoid heels|flat shoes only|only flat (?:shoes|sandals)|flat sandals only/.test(text) && category === 'footwear' && /\b(heels?|pumps?|stilettos?|wedges?)\b/i.test(name)) return false;
  if (core && /\bmodest\b|more coverage|avoid revealing/.test(text) && (coverage === 'low' || /\b(plunging|backless|micro|strapless|cut[- ]out)\b/i.test(name))) return false;
  if (/no crop|avoid crop/.test(text) && /\bcrop(?:ped)?\b/i.test(name)) return false;
  if (/no short|avoid short|no mini/.test(text) && /\b(shorts?|mini|micro)\b/i.test(name)) return false;
  return true;
}
