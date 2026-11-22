// Minimal RSS 2.0 / Atom reader for fashion press feeds. Dependency-free so it runs
// under Deno (edge runtime) and jest alike. Malformed or non-feed input yields [].

export type FeedItem = {
  title: string;
  link: string;
  description: string;
  publishedAt: string | null;
  publisher: string;
  /** Publisher photo for the story (https only), when the feed provides one. */
  image?: string | null;
};

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 ? String.fromCodePoint(value) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Text content of the first <tag>…</tag> in block, CDATA unwrapped and entities decoded. */
function tagText(block: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
  if (!match) return '';
  const raw = match[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(raw);
  return decodeEntities(cdata ? cdata[1] : raw).trim();
}

function toIso(value: string): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

const attr = (tag: string, name: string): string => {
  const match = new RegExp(`\\b${name}=["']([^"']+)["']`, 'i').exec(tag);
  return match ? decodeEntities(match[1]).trim() : '';
};
const httpsOnly = (url: string): string | null => url.startsWith('https://') ? url : null;

/** First usable photo: media:content, media:thumbnail, image enclosure, then the first <img> in the body. */
function feedImage(block: string, body: string): string | null {
  const tags = (name: string) => [...block.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(match => match[0]);
  for (const tag of [...tags('media:content'), ...tags('media:thumbnail')]) {
    const url = httpsOnly(attr(tag, 'url'));
    if (url) return url;
  }
  for (const tag of tags('enclosure')) {
    const type = attr(tag, 'type');
    const url = attr(tag, 'url');
    if ((type.startsWith('image/') || (!type && /\.(jpe?g|png|webp)(\?|$)/i.test(url))) && httpsOnly(url)) return url;
  }
  const img = /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(body);
  return img ? httpsOnly(decodeEntities(img[1]).trim()) : null;
}

function atomLink(block: string): string {
  const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map(match => match[1]);
  const preferred = links.find(attrs => !/rel=/i.test(attrs) || /rel=["']alternate["']/i.test(attrs));
  const href = preferred && /href=["']([^"']+)["']/i.exec(preferred);
  return href ? decodeEntities(href[1]).trim() : '';
}

export function parseFeed(xml: string, publisher: string): FeedItem[] {
  if (typeof xml !== 'string' || !xml) return [];
  const rssBlocks = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(match => match[1]);
  const atomBlocks = rssBlocks.length ? [] : [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(match => match[1]);

  const items: FeedItem[] = [];
  for (const block of rssBlocks) {
    const description = tagText(block, 'description');
    const content = tagText(block, 'content:encoded');
    const body = content.length > description.length ? content : description;
    items.push({
      title: tagText(block, 'title'),
      link: tagText(block, 'link'),
      description: body,
      publishedAt: toIso(tagText(block, 'pubDate') || tagText(block, 'dc:date')),
      publisher,
      image: feedImage(block, body),
    });
  }
  for (const block of atomBlocks) {
    const summary = tagText(block, 'summary');
    const content = tagText(block, 'content');
    const body = content.length > summary.length ? content : summary;
    items.push({
      title: tagText(block, 'title'),
      link: atomLink(block),
      description: body,
      publishedAt: toIso(tagText(block, 'published') || tagText(block, 'updated')),
      publisher,
      image: feedImage(block, body),
    });
  }
  return items.filter(item => item.title && item.link.startsWith('https://'));
}
