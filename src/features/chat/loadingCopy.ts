import type { ExpectedResponseKind } from './types';

export type WeeklyStage = 'strategy' | 'selection' | 'critique';

export function statusCopyFor(
  kind: ExpectedResponseKind,
  elapsedMs: number,
  stage?: WeeklyStage | null,
): string {
  if (kind === 'weekly_plan') {
    if (stage === 'selection') return 'Selecting outfits for each day...';
    if (stage === 'critique') return 'Quality-checking the week...';
    return 'Analyzing your wardrobe...';
  }
  if (kind === 'outfit') {
    if (elapsedMs >= 9000) return 'Almost there — finishing your look...';
    if (elapsedMs >= 4500) return 'Choosing pieces that work together...';
    return 'Styling your look...';
  }
  if (kind === 'search') return 'Finding real products...';
  // Plain chat: no label, the indicator shows typing dots. Only speak up if it runs long.
  if (elapsedMs >= 5000) return 'Still working on it...';
  return '';
}
