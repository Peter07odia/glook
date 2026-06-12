/**
 * One-time + on-demand wardrobe data cleanup.
 * Re-runs Gemini vision on items whose name/category/gender are unusable so
 * the AI stylist (and swap filtering) get trustworthy data. Auto-runs once per
 * user (AsyncStorage marker); the wardrobe screen offers a manual re-run.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { searchItemToWardrobeService, SavedWardrobeItem } from './searchItemToWardrobeService';
import { itemCategorizationService } from './itemCategorizationService';
import { looksLikeJunkName } from './wardrobeNameUtils';
import { logger } from '../lib/logger';

const AUTO_RUN_KEY = (userId: string) => `wardrobe_cleanup_done_${userId}`;
const DEFAULT_BATCH = 30; // bound vision-API cost per run

export interface CleanupResult {
  candidates: number;
  updated: number;
  failed: number;
  skipped: number;
}

/** Pure: which items need cleanup. Exported for testing. */
export function selectCleanupCandidates(
  items: SavedWardrobeItem[],
  limit: number = DEFAULT_BATCH
): SavedWardrobeItem[] {
  return items
    .filter(item => {
      const image = item.image_url || item.flat_lay_url;
      if (!image) return false; // vision needs an image
      const junkName = looksLikeJunkName(item.name);
      const noCategory = !item.category_type;
      const noGender = !item.gender_target || item.gender_target === 'unknown';
      return junkName || noCategory || noGender;
    })
    .slice(0, limit);
}

class WardrobeCleanupService {
  private running = false;

  isRunning(): boolean {
    return this.running;
  }

  /** Run cleanup for a user. Sequential vision calls; bounded batch. */
  async cleanupWardrobe(
    userId: string,
    onProgress?: (done: number, total: number) => void
  ): Promise<CleanupResult> {
    if (this.running) return { candidates: 0, updated: 0, failed: 0, skipped: 0 };
    this.running = true;
    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);
      const candidates = selectCleanupCandidates(items);
      let updated = 0;
      let failed = 0;

      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        const imageUrl = item.image_url || item.flat_lay_url!;
        const result = await itemCategorizationService.categorizeAndUpdateFashionItem(
          item.id,
          imageUrl,
          {
            force: true,
            renameIfJunk: { currentName: item.name },
            existingStyleAttributes: item.style_attributes ?? undefined,
          }
        );
        if (result.categoryType) updated += 1;
        else failed += 1;
        onProgress?.(i + 1, candidates.length);
      }

      logger.info('Wardrobe cleanup finished', { userId, candidates: candidates.length, updated, failed }, 'wardrobe');
      return { candidates: candidates.length, updated, failed, skipped: items.length - candidates.length };
    } finally {
      this.running = false;
    }
  }

  /** Auto-run once per user, in the background. Safe to call on every wardrobe visit. */
  async autoCleanupOnce(userId: string): Promise<void> {
    try {
      const done = await AsyncStorage.getItem(AUTO_RUN_KEY(userId));
      if (done) return;
      const result = await this.cleanupWardrobe(userId);
      // Only mark done when nothing was left behind by the batch cap —
      // otherwise the next visit picks up the remainder.
      if (result.candidates < DEFAULT_BATCH) {
        await AsyncStorage.setItem(AUTO_RUN_KEY(userId), new Date().toISOString());
      }
    } catch (err) {
      logger.warn('Auto wardrobe cleanup failed', { err }, 'wardrobe');
    }
  }
}

export const wardrobeCleanupService = new WardrobeCleanupService();
