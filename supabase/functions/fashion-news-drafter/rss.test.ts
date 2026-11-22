// Runs under both `deno test` and jest (no runtime-specific imports).
import { parseFeed } from './rss.ts';
import { assertEquals, test } from '../gemini-chat/testRuntime.ts';

const rss = `<?xml version="1.0"?><rss><channel><title>Vogue</title>
<item><title>First story</title><link>https://www.vogue.com/a</link>
<description>Short one</description><pubDate>Mon, 16 Nov 2026 10:00:00 GMT</pubDate></item>
<item><title><![CDATA[Second & story]]></title><link>https://www.vogue.com/b</link>
<description>B</description><pubDate>Tue, 17 Nov 2026 08:30:00 +0000</pubDate></item>
</channel></rss>`;

test('parseFeed parses RSS items', () => {
  const items = parseFeed(rss, 'Vogue');
  assertEquals(items.length, 2);
  assertEquals(items[0], {
    title: 'First story',
    link: 'https://www.vogue.com/a',
    description: 'Short one',
    publishedAt: '2026-11-16T10:00:00.000Z',
    publisher: 'Vogue',
  });
  assertEquals(items[1].title, 'Second & story');
});

test('parseFeed reads CDATA and content:encoded', () => {
  const xml = `<rss><channel><item><title>T</title><link>https://x.com/t</link>
<description>tiny</description>
<content:encoded><![CDATA[<p>Hi &amp; bye, a much longer body</p>]]></content:encoded>
<pubDate>Mon, 16 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  assertEquals(parseFeed(xml, 'X')[0].description, '<p>Hi & bye, a much longer body</p>');
});

test('parseFeed decodes entities in plain text', () => {
  const xml = `<rss><channel><item><title>Rock &amp; Roll &#8217;26 &quot;now&quot;</title>
<link>https://x.com/r</link><description>d</description></item></channel></rss>`;
  assertEquals(parseFeed(xml, 'X')[0].title, 'Rock & Roll ’26 "now"');
});

test('parseFeed parses Atom entries', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom story</title>
<link rel="alternate" href="https://hypebeast.com/z"/><updated>2026-11-18T12:00:00Z</updated>
<summary>Sum</summary></entry></feed>`;
  assertEquals(parseFeed(xml, 'Hypebeast'), [{
    title: 'Atom story',
    link: 'https://hypebeast.com/z',
    description: 'Sum',
    publishedAt: '2026-11-18T12:00:00.000Z',
    publisher: 'Hypebeast',
  }]);
});

test('parseFeed drops items without an https link or title', () => {
  const xml = `<rss><channel>
<item><title>No link</title><description>d</description></item>
<item><title>Http</title><link>http://insecure.com/a</link></item>
<item><title></title><link>https://x.com/empty-title</link></item>
<item><title>Good</title><link>https://x.com/good</link></item>
</channel></rss>`;
  assertEquals(parseFeed(xml, 'X').map(item => item.title), ['Good']);
});

test('parseFeed sets publishedAt null for unparseable dates', () => {
  const xml = `<rss><channel><item><title>T</title><link>https://x.com/t</link>
<pubDate>sometime soon</pubDate></item></channel></rss>`;
  assertEquals(parseFeed(xml, 'X')[0].publishedAt, null);
});

test('parseFeed returns [] for HTML or garbage', () => {
  assertEquals(parseFeed('<html><body>403 Forbidden</body></html>', 'X'), []);
  assertEquals(parseFeed('', 'X'), []);
});
