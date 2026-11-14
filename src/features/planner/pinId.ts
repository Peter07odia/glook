import type { OutfitItem } from './types';

/** The id a kept ("Keep this piece") outfit item is tracked by: its wardrobe id, else its own id. */
export const pinIdOf = (item: OutfitItem): string => item.wardrobeItemId ?? item.id;
