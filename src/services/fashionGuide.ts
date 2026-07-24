import type {
  WeeklyDressCode,
  WeeklyEventType,
  WeeklySpecialPreference,
  WeeklyTravelType,
} from '../features/planner/types';

export const FASHION_GUIDE_VERSION = '2026.1';

export interface FashionGuideRule {
  id: string;
  tags: string[];
  citation: string;
  priority: number;
  classification: 'hard' | 'soft';
  instruction: string;
}

export interface FashionRuleQuery {
  dressCode?: WeeklyDressCode;
  event?: WeeklyEventType;
  travel?: WeeklyTravelType;
  special?: WeeklySpecialPreference[];
  weather?: string | null;
}

const SOURCES = {
  attire: 'https://careerservices.fas.harvard.edu/resources/mcs-professional-attire-guide/',
  compatibility: 'https://openaccess.thecvf.com/content_CVPR_2019/html/Cucurull_Context-Aware_Visual_Compatibility_Prediction_CVPR_2019_paper.html',
  capsule: 'https://openaccess.thecvf.com/content_cvpr_2018/html/Hsiao_Creating_Capsule_Wardrobes_CVPR_2018_paper.html',
  layering: 'https://www.rei.com/learn/expert-advice/layering-basics.html',
};

const RULES: FashionGuideRule[] = [
  {
    id: 'composition.core',
    tags: ['always'],
    citation: SOURCES.compatibility,
    priority: 100,
    classification: 'hard',
    instruction: 'Use either one coordinated outfit set plus footwear, one dress plus footwear, or one top plus one bottom plus footwear. Do not duplicate core slots.',
  },
  {
    id: 'composition.accessories-optional',
    tags: ['always'],
    citation: SOURCES.compatibility,
    priority: 92,
    classification: 'hard',
    instruction: 'Accessories are optional and must never be used to hide a missing core garment.',
  },
  {
    id: 'rotation.weekly',
    tags: ['always'],
    citation: SOURCES.capsule,
    priority: 94,
    classification: 'hard',
    instruction: 'Tops, bottoms, dresses, and outfit sets may appear at most twice. Shoes and outerwear may repeat. Never repeat an identical complete outfit.',
  },
  {
    id: 'weather.layering-conditional',
    tags: ['always', 'weather'],
    citation: SOURCES.layering,
    priority: 90,
    classification: 'hard',
    instruction: 'Outerwear is conditional on temperature, precipitation, wind, exposure, activity, dress code, and layering compatibility. A compatible jacket, blazer, cardigan, or coat may be layered over a dress, an outfit set, or separates.',
  },
  {
    id: 'weather.outerwear-required',
    tags: ['cold-weather'],
    citation: SOURCES.layering,
    priority: 99,
    classification: 'hard',
    instruction: 'Include compatible outerwear when cold, wet, or exposed conditions make it necessary.',
  },
  {
    id: 'context.professional-attire',
    tags: ['business-casual', 'business-professional', 'formal', 'meeting', 'presentation', 'interview'],
    citation: SOURCES.attire,
    priority: 86,
    classification: 'soft',
    instruction: 'Match polish and formality to the user industry and occasion; do not assume one universal office uniform.',
  },
  {
    id: 'quality.compatibility',
    tags: ['always'],
    citation: SOURCES.compatibility,
    priority: 70,
    classification: 'soft',
    instruction: 'Score visual compatibility separately from practical versatility and personal preference.',
  },
  {
    id: 'quality.versatility',
    tags: ['always'],
    citation: SOURCES.capsule,
    priority: 68,
    classification: 'soft',
    instruction: 'Prefer useful weekly rotation, but do not sacrifice daily context or force unsuitable wardrobe items.',
  },
];

function isColdOrExposed(weather?: string | null): boolean {
  if (!weather) return false;
  const normalized = weather.toLowerCase();
  if (/snow|sleet|freez|cold|storm|heavy rain/.test(normalized)) return true;
  const celsius = normalized.match(/(-?\d+(?:\.\d+)?)\s*(?:°\s*)?c\b/);
  return Boolean(celsius && Number(celsius[1]) <= 12) || /windy|high winds/.test(normalized);
}

export function retrieveFashionGuideRules(query: FashionRuleQuery): FashionGuideRule[] {
  const tags = new Set<string>(['always']);
  if (query.dressCode) tags.add(query.dressCode);
  if (query.event) tags.add(query.event);
  if (query.travel) tags.add(query.travel);
  for (const preference of query.special || []) tags.add(preference);
  if (query.weather) tags.add('weather');
  if (isColdOrExposed(query.weather)) tags.add('cold-weather');

  return RULES
    .filter(rule => rule.tags.some(tag => tags.has(tag)))
    .sort((a, b) => b.priority - a.priority);
}
