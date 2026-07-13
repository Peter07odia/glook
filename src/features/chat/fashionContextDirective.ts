export type WardrobeOwnershipMode = 'chat' | 'planner';

/**
 * The wardrobe-usage rule injected into Gem's context. Grounding (the rich
 * wardrobe list) is shared across modes; only this ownership constraint
 * differs — the weekly planner is strict (owned items only), free-form chat
 * is wardrobe-first and may suggest searchable pieces for genuine gaps.
 */
export function buildOwnershipDirective(mode: WardrobeOwnershipMode): string {
  if (mode === 'planner') {
    return [
      "Wardrobe rule: build every outfit using ONLY the items in the user's",
      'wardrobe above, referencing each by its [w:Name] tag. Do not include or',
      'suggest any item the user does not already own.',
    ].join(' ');
  }
  return [
    "Wardrobe rule: build from the user's owned wardrobe items first, referencing",
    'each by its [w:Name] tag. Only when the wardrobe genuinely lacks a needed',
    'piece, suggest a searchable item with a [s:Description] tag and make clear it',
    'is a suggestion to buy, not something they already own.',
  ].join(' ');
}
