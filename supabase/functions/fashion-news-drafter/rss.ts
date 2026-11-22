// Minimal RSS 2.0 / Atom reader for fashion press feeds. Dependency-free so it runs
// under Deno (edge runtime) and jest alike. Malformed or non-feed input yields [].

export type FeedItem = {
  title: string;
  link: string;
  description: string;
  publishedAt: string | null;
  publisher: string;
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
    items.push({
      title: tagText(block, 'title'),
      link: tagText(block, 'link'),
      description: content.length > description.length ? content : description,
      publishedAt: toIso(tagText(block, 'pubDate') || tagText(block, 'dc:date')),
      publisher,
    });
  }
  for (const block of atomBlocks) {
    const summary = tagText(block, 'summary');
    const content = tagText(block, 'content');
    items.push({
      title: tagText(block, 'title'),
      link: atomLink(block),
      description: content.length > summary.length ? content : summary,
      publishedAt: toIso(tagText(block, 'published') || tagText(block, 'updated')),
      publisher,
    });
  }
  return items.filter(item => item.title && item.link.startsWith('https://'));
}
