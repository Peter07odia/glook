export interface AdviceValue {
  name: string;
  swatch?: string;
}

export interface AdviceRow {
  label: string;
  values: AdviceValue[];
}

export interface AdviceCard {
  title: string;
  description?: string;
  rows: AdviceRow[];
}

export interface AdviceAnswer {
  intro?: string;
  cards: AdviceCard[];
  outro?: string;
}

export interface AdviceSearchPayload {
  query: string;
  itemQueries: string[];
}

const COLOR_SWATCHES: Record<string, string> = {
  black: '#111827',
  white: '#F8FAFC',
  cream: '#FEF3C7',
  ivory: '#FFFBEB',
  navy: '#111827',
  blue: '#2563EB',
  'light blue': '#BFDBFE',
  'pale blue': '#DBEAFE',
  green: '#15803D',
  'forest green': '#14532D',
  olive: '#556B2F',
  'olive green': '#556B2F',
  pink: '#F9A8D4',
  'light pink': '#FBCFE8',
  red: '#DC2626',
  'dark red': '#991B1B',
  burgundy: '#7F1D1D',
  grey: '#6B7280',
  gray: '#6B7280',
  'dark grey': '#374151',
  'dark gray': '#374151',
  'charcoal grey': '#374151',
  'charcoal gray': '#374151',
  silver: '#CBD5E1',
  tan: '#D6B48D',
  brown: '#7C2D12',
  beige: '#E7D4B5',
};

const ROW_LABEL_PATTERN = /^([A-Za-z][A-Za-z /&-]{1,28}):\s*(.+)$/;
const TRAILING_PUNCTUATION_PATTERN = /[.;]+$/;
const NUMBERED_HEADING_PATTERN = /^\d+[.)]\s*/;

const normalizeLine = (value: string) =>
  value
    .replace(/\*\*/g, '')
    .replace(NUMBERED_HEADING_PATTERN, '')
    .trim();

const isLikelyHeading = (line: string) => {
  if (!line || line.length > 80) return false;
  if (ROW_LABEL_PATTERN.test(line)) return false;
  if (/[.!?]$/.test(line)) return false;
  const heading = line.replace(/:$/, '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9 '&/-]*(?:Suit|Look|Outfit|Palette|Combo|Combination|Style|Option|Set)$/i.test(heading)
    || /^[A-Z][A-Za-z0-9 '&/-]{2,40}$/.test(heading);
};

const normalizeHeadingTitle = (line: string) => line.replace(/:$/, '').trim();

const normalizeValueName = (value: string) =>
  value.replace(TRAILING_PUNCTUATION_PATTERN, '').trim();

const toAdviceValue = (rawValue: string): AdviceValue | null => {
  const name = normalizeValueName(rawValue);
  if (!name) return null;

  const swatch = COLOR_SWATCHES[name.toLowerCase()];
  return swatch ? { name, swatch } : { name };
};

const normalizeSearchTerm = (value: string) =>
  value
    .replace(/\s+/g, ' ')
    .replace(/[,.;]+$/g, '')
    .trim()
    .toLowerCase();

const parseRow = (line: string): AdviceRow | null => {
  const match = line.match(ROW_LABEL_PATTERN);
  if (!match) return null;

  const label = match[1].trim();
  const values = match[2]
    .split(/,|\bor\b/i)
    .map(toAdviceValue)
    .filter((value): value is AdviceValue => Boolean(value));

  if (!label || !values.length) return null;
  return { label, values };
};

const isUsefulCard = (card: AdviceCard) => card.title.length > 0 && card.rows.length >= 2;

const isShortDescriptionLine = (line: string) =>
  line.length <= 140 && /[.!]$/.test(line) && !ROW_LABEL_PATTERN.test(line);

export const parseAdviceAnswer = (text: string): AdviceAnswer | null => {
  const lines = text
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter(Boolean);

  if (lines.length < 5) return null;

  const introLines: string[] = [];
  const outroLines: string[] = [];
  const cards: AdviceCard[] = [];
  let index = 0;
  let sawCard = false;

  while (index < lines.length) {
    const line = lines[index];

    if (!isLikelyHeading(line)) {
      if (sawCard) {
        outroLines.push(line);
      } else {
        introLines.push(line);
      }
      index += 1;
      continue;
    }

    const descriptionLines: string[] = [];
    const rows: AdviceRow[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const candidate = lines[cursor];
      if (isLikelyHeading(candidate)) {
        break;
      }

      const row = parseRow(candidate);
      if (!row && !rows.length && descriptionLines.length < 2 && isShortDescriptionLine(candidate)) {
        descriptionLines.push(candidate);
        cursor += 1;
        continue;
      }

      if (!row) {
        break;
      }

      rows.push(row);
      cursor += 1;
    }

    const card = {
      title: normalizeHeadingTitle(line),
      description: descriptionLines.join(' ').trim() || undefined,
      rows,
    };
    if (!isUsefulCard(card)) {
      if (sawCard) {
        outroLines.push(line);
      } else {
        introLines.push(line);
      }
      index += 1;
      continue;
    }

    cards.push(card);
    sawCard = true;
    index = cursor;
  }

  if (cards.length < 2) return null;

  return {
    intro: introLines.join(' ').trim() || undefined,
    cards,
    outro: outroLines.join(' ').trim() || undefined,
  };
};

export const buildAdviceSearchPayload = (card: AdviceCard): AdviceSearchPayload => {
  const itemQueries = card.rows
    .flatMap(row => row.values.map(value => normalizeSearchTerm(value.name)))
    .filter((value, index, values) => value.length > 1 && values.indexOf(value) === index);

  return {
    query: [card.title, ...itemQueries].join(' ').replace(/\s+/g, ' ').trim(),
    itemQueries,
  };
};
