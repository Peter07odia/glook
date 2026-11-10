export type AccessoryType =
  | 'bag'
  | 'glasses'
  | 'watch'
  | 'earrings'
  | 'necklace'
  | 'bracelet'
  | 'ring'
  | 'hat'
  | 'belt'
  | 'scarf'
  | 'other';

type ItemKey = (item: any) => string;

export const MAX_ACCESSORIES = 3;

// Order matters: a "chain bag" is a bag and a "belt bag" is a bag.
const ACCESSORY_PATTERNS: readonly [Exclude<AccessoryType, 'other'>, RegExp][] = [
  ['bag', /\b(bags?|handbags?|clutch(es)?|purses?|totes?|crossbody|satchels?|backpacks?|bolsos?|carteras?)\b/],
  ['glasses', /\b(sunglasses|glasses|eyewear|spectacles|gafas|lentes|anteojos)\b/],
  ['watch', /\b(watch(es)?|timepieces?|reloj(es)?)\b/],
  ['earrings', /\b(earrings?|hoops?|studs?|aretes?|pendientes)\b/],
  ['necklace', /\b(necklaces?|chains?|pendants?|chokers?|collares|cadenas?)\b/],
  ['bracelet', /\b(bracelets?|bangles?|pulseras?)\b/],
  ['ring', /\b(rings?|anillos?)\b/],
  ['hat', /\b(hats?|caps?|beanies?|fedoras?|berets?|visors?|sombreros?|gorras?)\b/],
  ['belt', /\b(belts?|cinturon(es)?)\b/],
  ['scarf', /\b(scarf|scarves|shawls?|pashminas?|bufandas?)\b/],
];

const ACCESSORY_LABELS: Record<AccessoryType, string> = {
  bag: 'Bag',
  glasses: 'Glasses',
  watch: 'Watch',
  earrings: 'Earrings',
  necklace: 'Necklace',
  bracelet: 'Bracelet',
  ring: 'Ring',
  hat: 'Hat',
  belt: 'Belt',
  scarf: 'Scarf',
  other: 'Accessory',
};

const normalizeText = (value: unknown): string =>
  typeof value === 'string'
    ? value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    : '';

const matchAccessoryType = (value: unknown): AccessoryType | null => {
  const text = normalizeText(value);
  if (!text) return null;
  return ACCESSORY_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
};

export function getAccessoryType(item: any): AccessoryType {
  // The product name is the most specific signal; broad saved categories are last.
  const sources = [
    item?.name,
    item?.title,
    item?.analysisSubCategory,
    item?.analysisCategory,
    item?.supabaseCategoryName,
    item?.wardrobeCategoryType,
    item?.category,
  ];
  for (const source of sources) {
    const type = matchAccessoryType(source);
    if (type) return type;
  }
  return 'other';
}

export const getAccessoryLabel = (item: any): string => ACCESSORY_LABELS[getAccessoryType(item)];

const replacesAccessory = (existing: any, incoming: any, getKey: ItemKey): boolean => {
  if (getKey(existing) === getKey(incoming)) return true;
  const incomingType = getAccessoryType(incoming);
  return incomingType !== 'other' && getAccessoryType(existing) === incomingType;
};

export function addAccessoryToList(list: any[], item: any, getKey: ItemKey): any[] {
  return [...list.filter(existing => !replacesAccessory(existing, item, getKey)), item];
}

export function removeAccessoryFromList(list: any[], item: any, getKey: ItemKey): any[] {
  return list.filter(existing => getKey(existing) !== getKey(item));
}

export function isAccessoryLimitReached(list: any[], item: any, getKey: ItemKey): boolean {
  return list.length >= MAX_ACCESSORIES
    && !list.some(existing => replacesAccessory(existing, item, getKey));
}

export function isAccessoryOnCanvas(committed: any[], item: any, getKey: ItemKey): boolean {
  return committed.some(existing => getKey(existing) === getKey(item));
}

export function hasRemovedCommittedAccessory(committed: any[], draft: any[], getKey: ItemKey): boolean {
  return committed.some(existing => !isAccessoryOnCanvas(draft, existing, getKey));
}
