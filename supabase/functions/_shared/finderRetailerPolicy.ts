// Public retailer pages only. This list is separate from the USD/CAD catalog:
// Finder preserves the price/currency actually published by the requested page.
export const FINDER_STORES: Record<string, string> = {
  'fashionnova.com': 'Fashion Nova', 'universalworks.com': 'Universal Works',
  'universalworks.co.uk': 'Universal Works', 'boohooman.com': 'boohooMAN',
  'boohoo.com': 'boohoo', 'us.boohoo.com': 'boohoo', 'nordstrom.com': 'Nordstrom',
  'garmentory.com': 'Garmentory', 'zara.com': 'Zara', 'hm.com': 'H&M',
  'nike.com': 'Nike', 'asos.com': 'ASOS', 'endclothing.com': 'END.',
  'lulus.com': 'Lulus', 'skims.com': 'SKIMS', 'amiri.com': 'AMIRI',
  'cultgaia.com': 'Cult Gaia', 'fearofgod.com': 'Fear of God', 'kith.com': 'Kith',
  'jadedldn.com': 'Jaded London', 'lespecs.com': 'Le Specs', 'ninewest.com': 'Nine West',
  'representclo.com': 'Represent', 'size.ca': 'size?', 'nrml.ca': 'NRML',
  'us.balmain.com': 'Balmain', 'us.ohpolly.com': 'Oh Polly',
  'us.princesspolly.com': 'Princess Polly', 'us.puma.com': 'Puma',
  'us.self-portrait.com': 'Self-Portrait', 'whitefoxboutique.com': 'White Fox',
  'alexanderwang.com': 'Alexander Wang', 'balenciaga.com': 'Balenciaga',
  'deadstock.ca': 'Livestock', 'diffeyewear.com': 'DIFF Eyewear',
  'dolcevita.com': 'Dolce Vita', 'dynamiteclothing.com': 'Dynamite', 'gap.com': 'Gap',
  'meshki.us': 'MESHKI', 'miumiu.com': 'Miu Miu', 'prada.com': 'Prada',
  'prettylittlething.us': 'PrettyLittleThing', 'quay.com': 'Quay',
  'rickowens.eu': 'Rick Owens', 'riverisland.com': 'River Island',
  'solestop.com': 'Solestop', 'stevemadden.com': 'Steve Madden',
  'timberland.com': 'Timberland', 'birdies.com': 'Birdies', 'illesteva.com': 'illesteva',
  'app.houseofcb.com': 'House of CB',
};
export const finderRetailerHost = (url: URL) => {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  return host === 'www2.hm.com' ? 'hm.com' : host;
};
/** Discovery is broader than server scraping. Unknown retailers are never fetched by our server. */
export function finderDiscoveryUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.port || url.username || url.password
      || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host)
      || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host)
      || /(?:^|\.)(?:instagram|facebook|tiktok|pinterest|youtube|youtu\.be|pin\.it|twitter|x|serpapi|google|bing|api\.hasdata)\.(?:com|[a-z]{2,3})$/i.test(host)) return null;
    if (finderRetailerHost(url) === 'hm.com' && !/\/productpage\.\d+\.html$/.test(url.pathname)) return null;
    // Collection/search/inspiration URLs cannot stand in for an individual item.
    if (/(?:^|\/)(?:collections|categories|category|search|account|api|cart|checkout|blogs?|news|articles?|magazine)(?:\/|$)/i.test(url.pathname)
      && !/\/products\/[^/]+\/?$/.test(url.pathname)) return null;
    if (!/\/products\/[^/]+\/?$|\/[^/]+\.html$|\/product\/|\/prd\/|\/p\/|\/pd\/|\/pr-|\/style\/|\/t\/|\/s\/[^/]+\/\d+|\/sale\/\d+|\/listing\/\d+/i.test(url.pathname)
      && !(url.pathname === '/browse/product.do' && /^\d+$/.test(url.searchParams.get('pid') || ''))) return null;
    url.hash = ''; return url;
  } catch { return null; }
}
export function finderRetailerUrl(value: unknown): URL | null {
  const url = finderDiscoveryUrl(value);
  return url && FINDER_STORES[finderRetailerHost(url)] ? url : null;
}

