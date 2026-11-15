/**
 * Turns a retailer's raw product description into an organised layout:
 * a short overview, bullet points, and labelled facts (colour, composition,
 * lining, model, care…). Retailer copy often arrives as one shouted run-on
 * block with labels glued to the previous word ("CARBONEMATERIAL:50% …") and
 * repeated composition lines, so this splits, classifies and de-duplicates it.
 * Only the source text is reorganised; nothing is invented.
 */

export interface ProductFact {
  label: string;
  values: string[];
}

export interface StructuredProductDetails {
  overview: string;
  bullets: string[];
  facts: ProductFact[];
}

const FIBERS = [
  'cotton', 'wool', 'linen', 'nylon', 'cupro', 'silk', 'polyester', 'viscose', 'elastane',
  'cashmere', 'leather', 'polyamide', 'acetate', 'spandex', 'rayon', 'lyocell', 'modal',
  'alpaca', 'mohair', 'polyurethane', 'acrylic', 'hemp', 'tencel',
].join('|');

const LABELLED_KEYS = 'colou?r|materials?|composition|fabric|lining|care|fit|size|origin|made in';

const FACT_ORDER = ['Colour', 'Composition', 'Lining', 'Fit', 'Size', 'Model', 'Care', 'Origin'];

/** Mostly capitals: treat as shouting and convert to sentence case. */
function isShouting(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 12) return false;
  const upper = letters.replace(/[^A-Z]/g, '').length;
  return upper / letters.length > 0.6;
}

function normaliseUnits(text: string): string {
  return text.replace(/(\d)\s*cm\b/gi, '$1 cm').replace(/(\d)\s*mm\b/gi, '$1 mm');
}

function capitaliseFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function toSentenceCase(text: string, brand?: string): string {
  // Season/style codes such as FW26 keep their capitals.
  const codes = new Map<string, string>();
  let lowered = text.replace(/\b[A-Za-z]*\d[A-Za-z\d]*\b/g, token => {
    if (!/[A-Za-z]/.test(token) || /^\d+(cm|mm)$/i.test(token)) return token.toLowerCase();
    const key = `\u0000${codes.size}\u0000`;
    codes.set(key, token.toUpperCase());
    return key;
  }).toLowerCase();
  lowered = lowered.replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase());
  codes.forEach((value, key) => { lowered = lowered.split(key).join(value); });
  if (brand?.trim()) {
    const escaped = brand.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    lowered = lowered.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), brand.trim());
  }
  return lowered;
}

/** Break glued labels, fibres and model notes onto their own segments. */
function splitSegments(raw: string): string[] {
  let text = raw.replace(/\s+/g, ' ').trim();
  text = text.replace(new RegExp(`(${LABELLED_KEYS})\\s*:`, 'gi'), '\n$1:');
  text = text.replace(/([A-Za-z])(\d+(?:\.\d+)?\s*%)/g, '$1\n$2');
  text = text.replace(
    new RegExp(`(\\d+(?:\\.\\d+)?\\s*%\\s*(?:(?:new|virgin|organic|recycled|mulberry)\\s+)?(?:${FIBERS}))(?=[A-Za-z]{2,})`, 'gi'),
    '$1\n',
  );
  text = text.replace(/\s*((?:the\s+)?model\s+(?:is|wears)\b)/gi, '\n$1');
  return text.split('\n').map(segment => segment.trim().replace(/^[,;.\s]+|[,;\s]+$/g, '')).filter(Boolean);
}

/** Drop a leading product-name headline that runs straight into "This …". */
function dropHeadline(prose: string): string {
  const firstStop = prose.search(/[.!?]/);
  const firstSentence = firstStop === -1 ? prose : prose.slice(0, firstStop);
  const match = /\b(this|these)\b/i.exec(firstSentence);
  if (!match || match.index === 0) return prose;
  const prefix = firstSentence.slice(0, match.index).trim();
  if (/[,;:]/.test(prefix) || prefix.split(/\s+/).length > 14) return prose;
  return prose.slice(match.index);
}

function splitSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*/g) || [])
    .map(sentence => sentence.trim())
    .filter(sentence => sentence.replace(/[^A-Za-z]/g, '').length > 1);
}

function cleanValue(value: string, shouting: boolean): string {
  const tidy = normaliseUnits(value.replace(/\s*\+\s*/g, ', ').replace(/\s+/g, ' ').trim().replace(/[.;,]$/, ''));
  return shouting ? capitaliseFirst(tidy.toLowerCase()) : capitaliseFirst(tidy);
}

export function structureProductDetails(
  description: string | undefined,
  options: { title?: string; brand?: string; features?: string[] } = {},
): StructuredProductDetails {
  const raw = description?.trim() || '';
  const facts = new Map<string, string[]>();
  const addFact = (label: string, value: string) => {
    if (!value) return;
    const list = facts.get(label) || [];
    if (!list.some(existing => existing.toLowerCase() === value.toLowerCase())) list.push(value);
    facts.set(label, list);
  };

  const proseParts: string[] = [];
  let modelHeight = '';
  let modelSize = '';
  const shouting = isShouting(raw);

  if (raw && raw !== options.title?.trim()) {
    for (const segment of splitSegments(raw)) {
      let m: RegExpMatchArray | null;
      if ((m = segment.match(/^colou?r\s*:\s*(.+)$/i))) addFact('Colour', cleanValue(m[1], shouting));
      else if ((m = segment.match(/^(?:materials?|composition|fabric)\s*:\s*(.+)$/i))) addFact('Composition', cleanValue(m[1], shouting));
      else if ((m = segment.match(/^(.*?)\s*lining\s*:?\s*(.*\d+\s*%.*)$/i))) {
        const area = cleanValue(m[1], shouting);
        const value = cleanValue(m[2], shouting).toLowerCase();
        addFact('Lining', area ? `${area}: ${value}` : capitaliseFirst(value));
      } else if ((m = segment.match(/^(?:the\s+)?model\s+is\s+(.+)$/i))) modelHeight = normaliseUnits(m[1].replace(/[.;,]$/, '')).toLowerCase();
      else if ((m = segment.match(/^(?:the\s+)?model\s+wears\s+(?:a\s+)?(?:size\s+)?(.+)$/i))) modelSize = m[1].replace(/[.;,]$/, '').toUpperCase();
      else if ((m = segment.match(/^(care|fit|size|origin|made in)\s*:\s*(.+)$/i))) {
        const key = m[1].toLowerCase() === 'made in' ? 'Origin' : capitaliseFirst(m[1].toLowerCase());
        addFact(key, cleanValue(m[2], shouting));
      } else if (/\d+\s*%/.test(segment) && segment.length < 120) addFact('Composition', cleanValue(segment, shouting));
      else proseParts.push(segment);
    }
  }

  if (modelHeight || modelSize) {
    addFact('Model', [modelHeight, modelSize && `wears size ${modelSize}`].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()));
  }

  let prose = dropHeadline(proseParts.join(' ').replace(/\s+/g, ' ').trim());
  prose = normaliseUnits(shouting ? toSentenceCase(prose, options.brand) : prose);
  const sentences = splitSentences(prose).map(sentence => (/[.!?]$/.test(sentence) ? sentence : `${sentence}.`));

  const overview = sentences.slice(0, 2).join(' ');
  const bullets = sentences.slice(2).map(sentence => sentence.replace(/\.$/, ''));
  for (const feature of options.features || []) {
    const trimmed = feature.trim();
    if (trimmed && !bullets.some(existing => existing.toLowerCase() === trimmed.toLowerCase())) bullets.push(trimmed);
  }

  const orderedFacts = [...facts.entries()]
    .sort(([a], [b]) => {
      const ai = FACT_ORDER.indexOf(a); const bi = FACT_ORDER.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    })
    .map(([label, values]) => ({ label, values }));

  return { overview, bullets, facts: orderedFacts };
}
