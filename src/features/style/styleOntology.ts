// Single source of truth for fashion-style definitions across onboarding,
// chat intent, vision analysis, and search. `id` values are identical to
// (and drive) the persisted onboarding ids in
// src/components/onboarding/styleCatalog.ts — multi-word ids use spaces,
// never hyphens, because they are fed verbatim into search queries.

export interface StyleDNA {
  silhouette: string;
  palette: string;
  fabrics: string;
  footwear: string;
  dressCodeRange: string;
  commonMistakes: string;
}

export interface StyleEntry {
  id: string;
  label: string;
  description: string;
  aliases: string[];
  dna: StyleDNA;
}

export const STYLE_ONTOLOGY: StyleEntry[] = [
  {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed pieces for everyday wear.',
    aliases: ['everyday', 'laid back', 'relaxed'],
    dna: {
      silhouette: 'easy, comfortable, nothing fussy',
      palette: 'versatile basics — denim blue, white, grey, olive, black',
      fabrics: 'cotton, denim, jersey, canvas',
      footwear: 'sneakers, low boots, sandals',
      dressCodeRange: 'casual only',
      commonMistakes: 'avoid overly formal tailoring or fragile fabrics',
    },
  },
  {
    id: 'smart casual',
    label: 'Smart Casual',
    description: 'Polished basics with a relaxed edge.',
    aliases: ['business casual', 'elevated casual', 'smart-casual'],
    dna: {
      silhouette: 'tailored but relaxed; a step up from casual, short of a suit',
      palette: 'navy, grey, white, tan, muted tones',
      fabrics: 'cotton twill, fine knit, chino, unstructured wool',
      footwear: 'loafers, clean leather sneakers, chelsea boots',
      dressCodeRange: 'casual to business casual',
      commonMistakes: 'avoid athletic wear, graphic tees, distressed denim',
    },
  },
  {
    id: 'streetwear',
    label: 'Streetwear',
    description: 'Relaxed, trend-led layers and silhouettes.',
    aliases: ['street style', 'urban', 'hype'],
    dna: {
      silhouette: 'oversized, layered, relaxed proportions',
      palette: 'bold and high-contrast; black/white base with accent color',
      fabrics: 'heavy cotton, fleece, technical nylon, denim',
      footwear: 'statement sneakers, high-tops, chunky soles',
      dressCodeRange: 'casual only',
      commonMistakes: 'avoid formal tailoring or preppy neatness',
    },
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Simple lines and understated dressing.',
    aliases: ['minimal', 'clean', 'understated'],
    dna: {
      silhouette: 'clean, structured, uncluttered lines',
      palette: 'monochrome and neutral — white, black, grey, beige',
      fabrics: 'smooth cotton, wool, quality knits; matte finishes',
      footwear: 'simple leather shoes, minimal sneakers',
      dressCodeRange: 'casual to business casual',
      commonMistakes: 'avoid busy patterns, logos, or heavy embellishment',
    },
  },
  {
    id: 'classic',
    label: 'Classic',
    description: 'Timeless staples that never go out of style.',
    aliases: ['timeless', 'traditional'],
    dna: {
      silhouette: 'well-fitted, proportional, never trend-driven',
      palette: 'navy, white, camel, burgundy, grey',
      fabrics: 'wool, cotton poplin, leather, cashmere',
      footwear: 'oxfords, loafers, ballet flats, clean boots',
      dressCodeRange: 'smart casual to business',
      commonMistakes: 'avoid fast-fashion trends and loud prints',
    },
  },
  {
    id: 'athleisure',
    label: 'Athleisure',
    description: 'Sport-inspired styling with clean basics.',
    aliases: ['sporty', 'activewear', 'athletic'],
    dna: {
      silhouette: 'fitted or relaxed sportswear cuts; functional layering',
      palette: 'black, grey, white with a bright accent',
      fabrics: 'technical knit, jersey, fleece, performance blends',
      footwear: 'running shoes, clean trainers, slides',
      dressCodeRange: 'casual only',
      commonMistakes: 'avoid tailoring, delicate fabrics, or dress shoes',
    },
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Clean, polished looks for work and events.',
    aliases: ['business', 'workwear', 'formal office'],
    dna: {
      silhouette: 'structured and tailored; sharp lines',
      palette: 'navy, charcoal, black, white, subtle stripe',
      fabrics: 'suiting wool, cotton shirting, fine knit',
      footwear: 'oxfords, derbies, court heels, polished loafers',
      dressCodeRange: 'business casual to business formal',
      commonMistakes: 'avoid sportswear, distressed denim, loud casual pieces',
    },
  },
  {
    id: 'preppy',
    label: 'Preppy',
    description: 'Neat, collegiate-inspired and put-together.',
    aliases: ['collegiate', 'ivy', 'prep'],
    dna: {
      silhouette: 'neat, fitted, collegiate proportions',
      palette: 'navy, white, red, kelly green; stripes and checks',
      fabrics: 'oxford cotton, cable knit, chino, seersucker',
      footwear: 'boat shoes, loafers, clean white sneakers',
      dressCodeRange: 'casual to smart casual',
      commonMistakes: 'avoid streetwear volume or edgy/dark styling',
    },
  },
  {
    id: 'vintage',
    label: 'Vintage',
    description: 'Classic references with a retro feel.',
    aliases: ['retro', 'throwback'],
    dna: {
      silhouette: 'period-referencing cuts — high waists, wider legs',
      palette: 'warm, faded tones; mustard, rust, cream, brown',
      fabrics: 'corduroy, denim, tweed, printed cotton',
      footwear: 'retro sneakers, leather boots, mary janes',
      dressCodeRange: 'casual to smart casual',
      commonMistakes: 'avoid overtly modern technical fabrics or logos',
    },
  },
  {
    id: 'bohemian',
    label: 'Bohemian',
    description: 'Loose, expressive styling with texture.',
    aliases: ['boho', 'free-spirited'],
    dna: {
      silhouette: 'flowing, loose, layered',
      palette: 'earthy and warm; terracotta, olive, cream, jewel accents',
      fabrics: 'linen, crochet, suede, embroidered cotton',
      footwear: 'sandals, ankle boots, espadrilles',
      dressCodeRange: 'casual to smart casual',
      commonMistakes: 'avoid rigid tailoring or sleek minimalism',
    },
  },
  {
    id: 'edgy',
    label: 'Edgy',
    description: 'Darker tones, sharp cuts, and attitude.',
    aliases: ['grunge', 'rock', 'moto'],
    dna: {
      silhouette: 'lean, sharp, sometimes deconstructed',
      palette: 'black-dominant with grey, deep red, metallic accents',
      fabrics: 'leather, denim, distressed knit, technical black',
      footwear: 'combat boots, chunky boots, black sneakers',
      dressCodeRange: 'casual to smart casual',
      commonMistakes: 'avoid preppy brightness or soft romantic detail',
    },
  },
  {
    id: 'romantic',
    label: 'Romantic',
    description: 'Soft textures, gentle colors, fine detail.',
    aliases: ['feminine', 'soft', 'delicate'],
    dna: {
      silhouette: 'soft, draped, flowing; gentle volume',
      palette: 'pastels and soft neutrals; blush, cream, dusty blue',
      fabrics: 'silk, chiffon, lace, fine knit',
      footwear: 'ballet flats, delicate heels, soft boots',
      dressCodeRange: 'casual to dressy',
      commonMistakes: 'avoid harsh black, heavy hardware, or sporty cuts',
    },
  },
  {
    id: 'glamorous',
    label: 'Glamorous',
    description: 'Sharper, dressier, more statement-led looks.',
    aliases: ['glam', 'dressy', 'statement'],
    dna: {
      silhouette: 'body-conscious, sharp, statement-making',
      palette: 'black, jewel tones, metallics; high contrast',
      fabrics: 'satin, sequins, velvet, structured crepe',
      footwear: 'heels, embellished shoes, sleek boots',
      dressCodeRange: 'smart casual to formal/evening',
      commonMistakes: 'avoid casual basics, athletic wear, or muted flat looks',
    },
  },
  {
    id: 'quiet luxury',
    label: 'Quiet Luxury',
    description: 'Understated, refined, quality-first pieces.',
    aliases: ['understated luxury', 'stealth wealth', 'old money', 'luxury'],
    dna: {
      silhouette: 'relaxed but tailored; nothing tight or flashy',
      palette: 'neutral — camel, ivory, grey, navy, black; low contrast',
      fabrics: 'wool, cashmere, silk, fine cotton; quality over logos',
      footwear: 'leather loafers, clean minimal sneakers, suede boots',
      dressCodeRange: 'smart casual to business casual',
      commonMistakes: 'avoid logos, tight/glam cuts, high-contrast or neon color',
    },
  },
  {
    id: 'eclectic',
    label: 'Eclectic',
    description: 'Bold mixes of prints, eras, and color.',
    aliases: ['maximalist', 'mixed', 'expressive'],
    dna: {
      silhouette: 'mixed proportions; intentional clash',
      palette: 'bold and varied; unexpected color pairings',
      fabrics: 'mixed textures and prints across eras',
      footwear: 'statement shoes that contrast the outfit',
      dressCodeRange: 'casual to dressy',
      commonMistakes: 'avoid fully matched or strictly minimal looks',
    },
  },
];

const byId = new Map(STYLE_ONTOLOGY.map(s => [s.id, s]));

// All searchable terms (id + label + aliases), longest first so a multi-word
// style like "smart casual" wins over the contained "casual".
const RESOLVE_TERMS: Array<{ id: string; term: string }> = STYLE_ONTOLOGY
  .flatMap(s => [s.id, s.label, ...s.aliases].map(term => ({ id: s.id, term: term.toLowerCase() })))
  .sort((a, b) => b.term.length - a.term.length);

/**
 * Resolves the canonical style id from free text by whole-word match of any
 * id/label/alias. Returns null when no style is present. Whole-word matching
 * prevents false hits like "classical" → "classic".
 */
export function resolveStyleId(text: string): string | null {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const { id, term } of RESOLVE_TERMS) {
    if (hay.includes(` ${term} `)) return id;
  }
  return null;
}

export function getStyleDNA(id: string): StyleDNA | null {
  return byId.get(id)?.dna ?? null;
}

/** Compact single-line style DNA for injection into a model prompt. */
export function formatStyleDNAForPrompt(id: string): string | null {
  const entry = byId.get(id);
  if (!entry) return null;
  const d = entry.dna;
  return `${entry.label} style DNA — silhouette: ${d.silhouette}; palette: ${d.palette}; fabrics: ${d.fabrics}; footwear: ${d.footwear}; dress code: ${d.dressCodeRange}; avoid: ${d.commonMistakes}.`;
}
