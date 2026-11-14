import { generateCandidates, type Candidate } from '../../../stylist/engine/candidates';
import { CORE_CATEGORIES, inBand, type EngineItem } from '../../../stylist/engine/engineItem';
import { finishOutfit } from '../../../stylist/engine/finish';
import { activityAllowed, formalityOverlaps } from '../../../stylist/engine/hardRules';
import { occasionToRequirement } from '../../../stylist/occasionBand';
import type { DayRequirement, Level } from '../../../stylist/types';
import type { GemTool } from '../types';
import { bandLabel, dressinessArg, engineItemsOf, errorResult, idError, isDateKey, resolveItemIds, str, strList } from './shared';

const MAX_OPTIONS = 3;
/** Candidates scored before must-include filtering, so a must-include piece still finds partners. */
const CANDIDATE_POOL = 384;

/** Does the item pass the engine's per-item band filters for this day? */
function fitsDay(item: EngineItem, req: DayRequirement): boolean {
  const formalityOk = formalityOverlaps(item.attrs, req.formality);
  const warmthOk = !CORE_CATEGORIES.has(item.category) || inBand(item.attrs.warmth, req.warmth);
  const modestOk = !(req.modest && CORE_CATEGORIES.has(item.category) && item.attrs.coverage === 'low');
  return formalityOk && warmthOk && modestOk && activityAllowed(item, req);
}

/** A copy of the item that passes the day's filters: how a must-include piece is exempted. */
function exempted(item: EngineItem, req: DayRequirement): EngineItem {
  const [wLo, wHi] = req.warmth;
  return {
    ...item,
    attrs: {
      ...item.attrs,
      formality: req.formality[0],
      formalityMax: req.formality[1],
      warmth: Math.min(wHi, Math.max(wLo, item.attrs.warmth)) as Level,
      activity: activityAllowed(item, req) ? item.attrs.activity : req.activity,
      coverage: req.modest && item.attrs.coverage === 'low' ? 'medium' : item.attrs.coverage,
    },
  };
}

const idsOf = (c: Candidate): string[] => [
  ...c.core.map(i => i.id),
  c.footwear.id,
  ...(c.outerwear ? [c.outerwear.id] : []),
  ...(c.bag ? [c.bag.id] : []),
];

export const buildOutfitTool: GemTool = {
  name: 'build_outfit',
  declaration: {
    name: 'build_outfit',
    description:
      "Build complete outfits from the user's own wardrobe for an occasion. Always use this instead of inventing combinations. Then show the best one with present_outfit. Returns up to 3 options with item ids, and gaps when the wardrobe lacks a piece. Use mustIncludeItemIds to build around a piece and avoidItemIds to swap pieces out.",
    parameters: {
      type: 'object',
      properties: {
        occasion: { type: 'string', description: 'What the outfit is for, in the user\'s words, e.g. "job interview".' },
        date: { type: 'string', description: 'YYYY-MM-DD; defaults to today.' },
        dressinessMin: { type: 'integer', description: 'Only when the user states a dressiness. 1 sporty to 5 formal.' },
        dressinessMax: { type: 'integer', description: 'Only when the user states a dressiness. 1 sporty to 5 formal.' },
        look: { type: 'string', description: 'Desired look, e.g. "elegant", "minimal".' },
        mustIncludeItemIds: { type: 'array', items: { type: 'string' } },
        avoidItemIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['occasion'],
    },
  },
  statusLabel: () => 'Putting a look together',
  async execute(args, ctx) {
    const occasion = str(args, 'occasion');
    if (!occasion) return errorResult('build_outfit needs an occasion.');
    const date = isDateKey(args.date) ? args.date : ctx.today;
    const forecast = await ctx.getForecast(date).catch(() => null);
    const req = occasionToRequirement({ occasion, date, forecast, dressiness: dressinessArg(args), look: str(args, 'look') });

    const all = engineItemsOf(ctx);
    const byId = new Map(all.map(i => [i.id, i]));
    const mustResolution = resolveItemIds(strList(args, 'mustIncludeItemIds'), byId.keys());
    const mustError = idError(mustResolution);
    if (mustError) return errorResult(mustError);
    const mustIds = mustResolution.resolved;
    const must = mustIds.map(id => byId.get(id)!);
    const avoidIds = resolveItemIds(strList(args, 'avoidItemIds'), byId.keys()).resolved;
    const avoid = new Set(avoidIds.filter(id => !mustIds.includes(id)));
    const exempt = new Set(must.filter(i => !fitsDay(i, req)).map(i => i.id));

    const pool = all.filter(i => !avoid.has(i.id)).map(i => (exempt.has(i.id) ? exempted(i, req) : i));
    const { candidates, gaps } = generateCandidates(pool, req, ctx.prefs, { keep: CANDIDATE_POOL });

    // Core pieces and shoes must be in the candidate; outer layers and accessories are added to it.
    const mustInCandidate = must.filter(i => CORE_CATEGORIES.has(i.category) || i.category === 'footwear');
    const mustOuter = must.find(i => i.category === 'outerwear');
    const mustAccessories = must.filter(i => i.category === 'accessories');
    const matching = candidates.filter(c => mustInCandidate.every(m => idsOf(c).includes(m.id)));

    const picked: Candidate[] = [];
    const seen = new Set<string>();
    for (const c of matching) {
      if (seen.has(c.signature)) continue;
      seen.add(c.signature);
      picked.push(c);
      if (picked.length === MAX_OPTIONS) break;
    }

    const exemptNotes = must
      .filter(i => exempt.has(i.id))
      .map(i => `${i.name} is outside the ${bandLabel(req.formality)} range for this; kept because you asked for it`);

    const options = picked.map(c => {
      const finished = finishOutfit(c, pool, req, ctx.prefs);
      const outerwear = mustOuter ?? finished.outerwear;
      const accessories = mustAccessories.some(a => a.isBag)
        ? mustAccessories
        : [...finished.accessories, ...mustAccessories];
      const pieces = [
        ...finished.core,
        ...(finished.footwear ? [finished.footwear] : []),
        ...(outerwear ? [outerwear] : []),
        ...accessories,
      ].map(i => byId.get(i.id) ?? i);
      return {
        items: pieces.map(i => ({ id: i.id, name: i.name, category: i.category })),
        why: [...exemptNotes, ...c.notes],
      };
    });

    const gapReasons = gaps.map(g => g.reason);
    if (!options.length && must.length && candidates.length) {
      gapReasons.push(`nothing pairs with ${must.map(i => i.name).join(' and ')} at ${bandLabel(req.formality)}`);
    }

    return {
      response: {
        requirement: `${req.label}: ${bandLabel(req.formality)}`,
        options,
        gaps: gapReasons,
      },
    };
  },
};
