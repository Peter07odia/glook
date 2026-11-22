import { cleanUrl } from './candidates.ts';
import type { FeedItem } from './rss.ts';

export const TOPICS = ['seasonal-trends', 'designer-drops', 'street-style'] as const;
export type Topic = typeof TOPICS[number];
export type Pick = { index: number; topic: Topic };

export type DraftRow = {
  slug: string;
  topic_slug: Topic;
  title: string;
  summary: string;
  body: string[];
  sources: { label: string; publisher: string; url: string; image?: { url: string; alt: string; credit: string } }[];
  styling_note: string | null;
  origin: 'auto';
  published_at: null;
};

const MAX_PICKS = 4;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isTopic = (value: unknown): value is Topic => TOPICS.includes(value as Topic);

/** Validated story picks from the model: in-range, unique, known topic, max 4. */
export function parsePicks(raw: unknown, candidateCount: number): Pick[] {
  if (!isObject(raw) || !Array.isArray(raw.picks)) return [];
  const picks: Pick[] = [];
  const used = new Set<number>();
  for (const entry of raw.picks) {
    if (!isObject(entry) || !isTopic(entry.topic)) continue;
    const index = entry.index;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= candidateCount) continue;
    if (used.has(index)) continue;
    used.add(index);
    picks.push({ index, topic: entry.topic });
    if (picks.length === MAX_PICKS) break;
  }
  return picks;
}

export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return slug || 'story';
}

export const withSuffix = (slug: string, n: number) => `${slug}-${n}`;

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
};

/** A schema-valid draft row from the writer's JSON, or null if anything required is unusable. */
export function buildDraft(raw: unknown, item: FeedItem, topic: Topic): DraftRow | null {
  if (!isObject(raw)) return null;
  const title = text(raw.title, 120);
  const summary = text(raw.summary, 300);
  if (!title || !summary || !Array.isArray(raw.body) || raw.body.length < 1 || raw.body.length > 3) return null;
  const body = raw.body.map(paragraph => text(paragraph, 900));
  if (body.some(paragraph => paragraph === null)) return null;

  const modelSlug = typeof raw.slug === 'string' ? slugify(raw.slug) : 'story';
  return {
    slug: modelSlug === 'story' ? slugify(title) : modelSlug,
    topic_slug: topic,
    title,
    summary,
    body: body as string[],
    sources: [{
      label: 'Read the full story',
      publisher: item.publisher,
      url: cleanUrl(item.link),
      ...(item.image ? { image: { url: item.image, alt: title, credit: item.publisher } } : {}),
    }],
    styling_note: text(raw.styling_note, 200),
    origin: 'auto',
    published_at: null,
  };
}
