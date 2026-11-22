// Runs under both `deno test` and jest (no runtime-specific imports).
import { buildDraft, parsePicks, slugify, withSuffix } from './draft.ts';
import type { FeedItem } from './rss.ts';
import { assertEquals, test } from '../gemini-chat/testRuntime.ts';

const item: FeedItem = {
  title: 'Fear of God Collection TEN',
  link: 'https://hypebeast.com/2026/11/fear-of-god-ten',
  description: 'd',
  publishedAt: '2026-11-22T09:46:18.000Z',
  publisher: 'Hypebeast',
};

const story = {
  title: 'Fear of God opens its tenth chapter',
  summary: 'Collection TEN arrives with a debut in-house trainer.',
  body: ['First paragraph.', 'Second paragraph.'],
  styling_note: 'a relaxed tonal outfit with a long coat and clean sneakers',
  slug: 'fear-of-god-collection-ten',
};

test('parsePicks drops bad index, duplicate and unknown topic', () => {
  const picks = parsePicks({ picks: [
    { index: 0, topic: 'street-style' },
    { index: 0, topic: 'street-style' },
    { index: 9, topic: 'designer-drops' },
    { index: 1, topic: 'beauty' },
    { index: 1.5, topic: 'designer-drops' },
  ] }, 3);
  assertEquals(picks, [{ index: 0, topic: 'street-style' }]);
});

test('parsePicks caps at 4', () => {
  const raw = { picks: [0, 1, 2, 3, 4, 5].map(index => ({ index, topic: 'seasonal-trends' })) };
  assertEquals(parsePicks(raw, 6).length, 4);
});

test('parsePicks returns [] for non-object input', () => {
  assertEquals(parsePicks(null, 3), []);
  assertEquals(parsePicks('nope', 3), []);
  assertEquals(parsePicks({ picks: 'x' }, 3), []);
});

test('buildDraft builds the exact source entry and draft fields', () => {
  assertEquals(buildDraft(story, item, 'designer-drops'), {
    slug: 'fear-of-god-collection-ten',
    topic_slug: 'designer-drops',
    title: 'Fear of God opens its tenth chapter',
    summary: 'Collection TEN arrives with a debut in-house trainer.',
    body: ['First paragraph.', 'Second paragraph.'],
    sources: [{ label: 'Read the full story', publisher: 'Hypebeast', url: 'https://hypebeast.com/2026/11/fear-of-god-ten' }],
    styling_note: 'a relaxed tonal outfit with a long coat and clean sneakers',
    origin: 'auto',
    published_at: null,
  });
});

test('buildDraft rejects missing title, empty body and too many paragraphs', () => {
  assertEquals(buildDraft({ ...story, title: '  ' }, item, 'street-style'), null);
  assertEquals(buildDraft({ ...story, body: [] }, item, 'street-style'), null);
  assertEquals(buildDraft({ ...story, body: ['ok', ''] }, item, 'street-style'), null);
  assertEquals(buildDraft({ ...story, body: ['a', 'b', 'c', 'd'] }, item, 'street-style'), null);
  assertEquals(buildDraft('not json', item, 'street-style'), null);
});

test('buildDraft rejects over-long fields', () => {
  assertEquals(buildDraft({ ...story, title: 'x'.repeat(121) }, item, 'street-style'), null);
  assertEquals(buildDraft({ ...story, summary: 'x'.repeat(301) }, item, 'street-style'), null);
  assertEquals(buildDraft({ ...story, body: ['x'.repeat(901)] }, item, 'street-style'), null);
});

test('buildDraft drops an over-long or missing styling note instead of failing', () => {
  assertEquals(buildDraft({ ...story, styling_note: 'x'.repeat(201) }, item, 'street-style')?.styling_note, null);
  assertEquals(buildDraft({ ...story, styling_note: undefined }, item, 'street-style')?.styling_note, null);
});

test('buildDraft derives the slug from the title when the model slug is unusable', () => {
  assertEquals(buildDraft({ ...story, slug: '' }, item, 'street-style')?.slug, 'fear-of-god-opens-its-tenth-chapter');
});

test('slugify makes a valid slug', () => {
  assertEquals(slugify('Bad Bunny’s BadBo: 2 new colourways!'), 'bad-bunnys-badbo-2-new-colourways');
  assertEquals(slugify('Café Crème — Été'), 'cafe-creme-ete');
  assertEquals(slugify('!!!'), 'story');
  assertEquals(slugify('a'.repeat(100)).length, 80);
  assertEquals(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slugify(`${'ab-'.repeat(40)}c`)), true);
});

test('withSuffix appends a number', () => {
  assertEquals(withSuffix('fear-of-god', 2), 'fear-of-god-2');
});

test('buildDraft stores the cleaned source link without tracking params', () => {
  const tracked = { ...item, link: 'https://hypebeast.com/2026/11/fear-of-god-ten?utm_source=rss' };
  assertEquals(buildDraft(story, tracked, 'designer-drops')?.sources[0].url, 'https://hypebeast.com/2026/11/fear-of-god-ten');
});

test('buildDraft attaches the publisher photo with credit', () => {
  const withPhoto = { ...item, image: 'https://image-cdn.hypb.st/fog.jpg' };
  assertEquals(buildDraft(story, withPhoto, 'designer-drops')?.sources[0], {
    label: 'Read the full story',
    publisher: 'Hypebeast',
    url: 'https://hypebeast.com/2026/11/fear-of-god-ten',
    image: { url: 'https://image-cdn.hypb.st/fog.jpg', alt: 'Fear of God opens its tenth chapter', credit: 'Hypebeast' },
  });
});
