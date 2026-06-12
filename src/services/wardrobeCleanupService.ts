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
const MAX_AUTO_RUNS = 3;

export interface CleanupResult {
  totalItems: number;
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

  /**
   * Run cleanup for a user. Sequential vision calls; bounded batch.
   * Returns null (not a zeroed result) when another run is already in
   * progress, so callers can distinguish "ran with nothing to do" from
   * "didn't run at all".
   */
  async cleanupWardrobe(
    userId: string,
    onProgress?: (done: number, total: number) => void
  ): Promise<CleanupResult | null> {
    if (this.running) return null;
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
      return {
        totalItems: items.length,
        candidates: candidates.length,
        updated,
        failed,
        skipped: items.length - candidates.length,
      };
    } finally {
      this.running = false;
    }
  }

  /**
   * Auto-run on wardrobe visits, at most MAX_AUTO_RUNS background passes per
   * user. A clean finish (everything processed) marks done immediately; a
   * capped/failed pass increments the counter so stuck items can't burn
   * vision quota on every visit forever. Manual cleanup stays available.
   */
  async autoCleanupOnce(userId: string): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(AUTO_RUN_KEY(userId));
      // Legacy ISO-date markers (and garbage) parse to a number >= MAX_AUTO_RUNS or NaN — treat both as done.
      const runs = raw === null ? 0 : (Number.isNaN(parseInt(raw, 10)) ? MAX_AUTO_RUNS : parseInt(raw, 10));
      if (runs >= MAX_AUTO_RUNS) return;

      const result = await this.cleanupWardrobe(userId);
      if (!result) return; // another run in progress — leave the counter alone

      const finished = result.totalItems > 0 && result.candidates < DEFAULT_BATCH && result.failed === 0;
      await AsyncStorage.setItem(
        AUTO_RUN_KEY(userId),
        String(finished ? MAX_AUTO_RUNS : runs + 1)
      );
    } catch (err) {
      logger.warn('Auto wardrobe cleanup failed', { err }, 'wardrobe');
    }
  }
}

export const wardrobeCleanupService = new WardrobeCleanupService();
