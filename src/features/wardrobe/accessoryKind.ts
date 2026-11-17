/**
 * The kind of an accessory (bag, sunglasses, necklace …). The wardrobe files
 * every accessory under one category; swaps and "add an accessory" need the
 * kind so a bag is swapped for a bag, not sunglasses.
 */

export type AccessoryKind =
  | 'bag'
  | 'sunglasses'
  | 'necklace'
  | 'earrings'
  | 'bracelet'
  | 'ring'
  | 'watch'
  | 'belt'
  | 'hat'
  | 'scarf'
  | 'hair';

/** Kinds in the order they are offered; noun is used in searches. */
export const ACCESSORY_KINDS: Array<{ kind: AccessoryKind; label: string; plural: string; noun: string }> = [
  { kind: 'bag', label: 'Bag', plural: 'bags', noun: 'handbag' },
  { kind: 'sunglasses', label: 'Sunglasses', plural: 'sunglasses', noun: 'sunglasses' },
  { kind: 'necklace', label: 'Necklace', plural: 'necklaces', noun: 'necklace' },
  { kind: 'earrings', label: 'Earrings', plural: 'earrings', noun: 'earrings' },
  { kind: 'bracelet', label: 'Bracelet', plural: 'bracelets', noun: 'bracelet' },
  { kind: 'watch', label: 'Watch', plural: 'watches', noun: 'watch' },
  { kind: 'ring', label: 'Ring', plural: 'rings', noun: 'ring' },
  { kind: 'belt', label: 'Belt', plural: 'belts', noun: 'belt' },
  { kind: 'hat', label: 'Hat', plural: 'hats', noun: 'hat' },
  { kind: 'scarf', label: 'Scarf', plural: 'scarves', noun: 'scarf' },
  { kind: 'hair', label: 'Hair accessory', plural: 'hair accessories', noun: 'hair clip' },
];

/** Checked in order: bag first, so a "chain strap bag" or a bag "with studs" stays a bag. */
const PATTERNS: Array<[AccessoryKind, RegExp]> = [
  ['bag', /\b(bags?|handbags?|totes?|clutch(es)?|purses?|backpacks?|crossbody|satchels?|hobo|pouch(es)?|wallets?|baguette|minaudi[eè]re)\b/i],
  ['sunglasses', /\b(sun ?glasses|shades|sunnies|eyewear|aviators?|glasses)\b/i],
  ['watch', /\bwatch(es)?\b/i],
  ['necklace', /\b(necklaces?|pendants?|chokers?|chains?)\b/i],
  ['earrings', /\b(earrings?|hoops?|studs?|ear cuffs?|ear climbers?)\b/i],
  ['bracelet', /\b(bracelets?|bangles?|cuffs?)\b/i],
  ['ring', /\brings?\b/i],
  ['belt', /\bbelts?\b/i],
  ['hat', /\b(hats?|caps?|beanies?|berets?|fedoras?|visors?)\b/i],
  ['scarf', /\b(scarf|scarves|shawls?|bandanas?)\b/i],
  ['hair', /\b(hair ?(clips?|claws?|bands?|ties?|pins?)|headbands?|scrunchies?|barrettes?)\b/i],
];

export function accessoryKindFromText(text: string | null | undefined): AccessoryKind | null {
  if (!text) return null;
  return PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** The kind from the photo analysis type, else the name. */
export function accessoryKindOf(item: {
  name?: string | null;
  style_attributes?: { categorization?: { detectedSubCategory?: unknown } } | null;
  ai_analysis?: { subCategory?: unknown } | null;
}): AccessoryKind | null {
  const sub = item.style_attributes?.categorization?.detectedSubCategory ?? item.ai_analysis?.subCategory;
  return accessoryKindFromText(typeof sub === 'string' ? sub : null) ?? accessoryKindFromText(item.name);
}

export const accessoryKindInfo = (kind: AccessoryKind) => ACCESSORY_KINDS.find(k => k.kind === kind)!;
