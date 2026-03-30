/**
 * Feedback Store
 * Tracks user behavior (saves, skips, swaps, chip taps) to build a taste profile
 * that influences future weekly plan generation.
 *
 * Uses Zustand with AsyncStorage persistence.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface OutfitFeedbackEntry {
  /** Items in the outfit */
  itemNames: string[];
  /** Timestamp of the action */
  timestamp: number;
  /** Metadata from items (colors, styles, formality) */
  colors?: string[];
  styles?: string[];
  occasions?: string[];
}

interface ItemSwapEntry {
  /** Original item that was replaced */
  originalName: string;
  /** New item that replaced it */
  replacementName: string;
  timestamp: number;
}

interface ChipTapEntry {
  itemName: string;
  source: 'wardrobe' | 'suggestion';
  timestamp: number;
}

interface FeedbackState {
  savedOutfits: OutfitFeedbackEntry[];
  skippedOutfits: OutfitFeedbackEntry[];
  itemSwaps: ItemSwapEntry[];
  chipTaps: ChipTapEntry[];

  /** Record a saved outfit */
  recordSave: (entry: OutfitFeedbackEntry) => void;
  /** Record a skipped outfit (viewed >2s but not saved) */
  recordSkip: (entry: OutfitFeedbackEntry) => void;
  /** Record an item swap in a planned outfit */
  recordSwap: (entry: ItemSwapEntry) => void;
  /** Record a chip tap (interest signal) */
  recordChipTap: (entry: ChipTapEntry) => void;

  /**
   * Generate a taste profile summary string from behavior data.
   * Returns null if fewer than 5 data points exist (cold start protection).
   */
  getTasteProfile: () => string | null;
}

/** Keep recent entries only (last 60 days) to prevent unbounded growth */
const RETENTION_MS = 60 * 24 * 60 * 60 * 1000;

function pruneOld<T extends { timestamp: number }>(entries: T[]): T[] {
  const cutoff = Date.now() - RETENTION_MS;
  return entries.filter(e => e.timestamp > cutoff);
}

export const useFeedbackStore = create<FeedbackState>()(
  persist(
    (set, get) => ({
      savedOutfits: [],
      skippedOutfits: [],
      itemSwaps: [],
      chipTaps: [],

      recordSave: (entry) => {
        set(state => ({
          savedOutfits: pruneOld([...state.savedOutfits, entry]).slice(-50),
        }));
      },

      recordSkip: (entry) => {
        set(state => ({
          skippedOutfits: pruneOld([...state.skippedOutfits, entry]).slice(-50),
        }));
      },

      recordSwap: (entry) => {
        set(state => ({
          itemSwaps: pruneOld([...state.itemSwaps, entry]).slice(-30),
        }));
      },

      recordChipTap: (entry) => {
        set(state => ({
          chipTaps: pruneOld([...state.chipTaps, entry]).slice(-50),
        }));
      },

      getTasteProfile: () => {
        const state = get();
        const totalPoints =
          state.savedOutfits.length +
          state.skippedOutfits.length +
          state.itemSwaps.length +
          state.chipTaps.length;

        // Cold start: don't inject preferences until enough data
        if (totalPoints < 5) return null;

        const parts: string[] = [];

        // Analyze saved outfit patterns
        if (state.savedOutfits.length >= 2) {
          const savedColors = countFrequency(state.savedOutfits.flatMap(o => o.colors || []));
          const savedStyles = countFrequency(state.savedOutfits.flatMap(o => o.styles || []));
          const savedOccasions = countFrequency(state.savedOutfits.flatMap(o => o.occasions || []));

          if (savedColors.length) parts.push(`Preferred colors: ${savedColors.slice(0, 4).join(', ')}`);
          if (savedStyles.length) parts.push(`Preferred styles: ${savedStyles.slice(0, 3).join(', ')}`);
          if (savedOccasions.length) parts.push(`Common occasions: ${savedOccasions.slice(0, 3).join(', ')}`);
        }

        // Analyze skipped patterns (what to avoid)
        if (state.skippedOutfits.length >= 2) {
          const skippedStyles = countFrequency(state.skippedOutfits.flatMap(o => o.styles || []));
          if (skippedStyles.length) {
            parts.push(`Often skips: ${skippedStyles.slice(0, 3).join(', ')} styles`);
          }
        }

        // Swap patterns
        if (state.itemSwaps.length >= 2) {
          parts.push(`Often swaps suggested items (prefers wardrobe pieces when available)`);
        }

        // Chip tap interest signals
        if (state.chipTaps.length >= 3) {
          const tappedItems = countFrequency(state.chipTaps.map(c => c.itemName));
          if (tappedItems.length) {
            parts.push(`Shows interest in items like: ${tappedItems.slice(0, 3).join(', ')}`);
          }
        }

        if (parts.length === 0) return null;

        return `User preferences (from behavior):\n${parts.join('\n')}`;
      },
    }),
    {
      name: 'outfit-feedback-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        savedOutfits: state.savedOutfits,
        skippedOutfits: state.skippedOutfits,
        itemSwaps: state.itemSwaps,
        chipTaps: state.chipTaps,
      }),
    }
  )
);

/** Count frequency of strings and return sorted by most frequent */
function countFrequency(items: string[]): string[] {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const lower = item.toLowerCase();
    counts[lower] = (counts[lower] || 0) + 1;
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
}
