/**
 * Soft outfit scoring. Hard rules are enforced elsewhere; this only ranks
 * outfits that already satisfy them. Pure; no runtime services.
 */
import type { ColorFamily, DayRequirement } from '../types';
import type { EngineItem, Outfit } from './engineItem';

export interface StylistPrefs {
  preferredStyles: string[];
  favoriteColors: ColorFamily[];
  avoidColors: ColorFamily[];
  recentlyWornIds: ReadonlySet<string>;
}

const hasStyle = (item: EngineItem, wanted: string[]): boolean =>
  item.styles.some(s => wanted.includes(s.toLowerCase()));

interface LookRule {
  keyword: string;
  satisfied: (items: EngineItem[]) => boolean;
}

const nonNeutralFamilies = (items: EngineItem[]): number =>
  new Set(items.filter(i => !i.attrs.isNeutral).map(i => i.attrs.colorFamily)).size;

const LOOK_RULES: LookRule[] = [
  { keyword: 'elegant', satisfied: items => items.some(i => hasStyle(i, ['classic', 'glamorous', 'quiet luxury'])) },
  { keyword: 'romantic', satisfied: items => items.some(i => hasStyle(i, ['romantic'])) },
  {
    keyword: 'sexy',
    satisfied: items => items.some(i => hasStyle(i, ['glamorous']) || i.attrs.coverage === 'low'),
  },
  { keyword: 'casual', satisfied: items => items.some(i => hasStyle(i, ['casual'])) },
  { keyword: 'statement', satisfied: items => items.some(i => i.attrs.statement) },
  {
    keyword: 'minimal',
    satisfied: items => items.every(i => i.attrs.patternScale === 'solid') && nonNeutralFamilies(items) <= 1,
  },
];

export function scoreOutfit(
  outfit: Outfit,
  req: DayRequirement,
  prefs: StylistPrefs,
): { score: number; notes: string[] } {
  const items = outfit.footwear ? [...outfit.core, outfit.footwear] : [...outfit.core];
  let score = 50;
  const notes: string[] = [];

  const families = nonNeutralFamilies(items);
  if (families <= 1) {
    score += 20;
    notes.push(families === 0 ? 'neutral palette' : 'one accent colour against neutrals');
  } else if (families === 2) {
    score += 8;
    notes.push('two colours that work together');
  } else {
    score -= 15;
    notes.push('busy colour mix');
  }

  const bold = items.filter(i => i.attrs.patternScale === 'bold').length;
  if (bold <= 1) {
    score += 10;
    notes.push('clean solid palette');
  } else {
    score -= 15;
    notes.push('competing bold patterns');
  }

  const levels = items.map(i => i.attrs.formality);
  const spread = levels.length ? Math.max(...levels) - Math.min(...levels) : 0;
  if (spread === 0) {
    score += 10;
    notes.push('consistent dressiness');
  } else if (spread === 1) {
    score += 5;
    notes.push('closely matched dressiness');
  }

  const preferred = prefs.preferredStyles.map(s => s.toLowerCase());
  if (preferred.length && items.some(i => hasStyle(i, preferred))) {
    score += 10;
    notes.push('matches your style');
  }

  const look = req.look?.toLowerCase();
  if (look) {
    const rule = LOOK_RULES.find(r => look.includes(r.keyword));
    if (rule && rule.satisfied(items)) {
      score += 10;
      notes.push(`fits the ${rule.keyword} look`);
    }
  }

  if (items.some(i => prefs.favoriteColors.includes(i.attrs.colorFamily))) {
    score += 5;
    notes.push('uses a colour you like');
  }
  if (items.some(i => prefs.avoidColors.includes(i.attrs.colorFamily))) {
    score -= 20;
    notes.push('uses a colour you avoid');
  }

  const recent = outfit.core.filter(i => prefs.recentlyWornIds.has(i.id)).length;
  if (recent > 0) {
    score -= 8 * recent;
    notes.push('recently worn piece');
  }

  if (req.comfortFirst && outfit.footwear?.isHeel) {
    score -= 15;
    notes.push('heels on a comfort-first day');
  }

  return { score: Math.max(0, Math.min(100, score)), notes };
}
