/**
 * Weekly rotation caps by category, shared by week assignment and the chooser
 * so a model choice can never exceed what assignment allows. The independent
 * auditor keeps its own copy of the same numbers. Pure.
 */
import type { WardrobeCategory } from '../../planner/types';

/** Most times a core piece of each category may be planned in one week. */
export const WEEKLY_CAPS: Readonly<Partial<Record<WardrobeCategory, number>>> = {
  tops: 2,
  bottoms: 3,
  dresses: 2,
  outfit_set: 2,
};

/** The weekly cap for a category; outerwear and anything uncapped is unlimited. */
export const weeklyCap = (category: WardrobeCategory): number => WEEKLY_CAPS[category] ?? Infinity;
