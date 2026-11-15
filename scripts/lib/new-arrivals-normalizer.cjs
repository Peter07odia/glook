const { createHash } = require('node:crypto');

const text = value => typeof value === 'string' ? value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : '';
const list = value => Array.isArray(value) ? value : [];
const unique = values => [...new Set(values.filter(Boolean))];
const allowedUrl = (value, hosts) => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && hosts.some(h => u.hostname === h || u.hostname.endsWith('.' + h)) ? u.href : null; } catch { return null; }
};
const productHosts = ['fashionnova.com', 'hm.com', 'asos.com', 'ssense.com'];
const imageHosts = ['cdn.shopify.com', 'image.hm.com', 'lp2.hm.com', 'hmgroup.com', 'asos-media.com', 'ssense.com', 'cloudinary.com'];

function normalizeNewArrival(raw, context) {
  const fn = context.retailer === 'fashionnova';
  const asos = context.retailer === 'asos';
  const ssense = context.retailer === 'ssense';
  const taxonomy = [raw.gender,raw.mainCatCode, raw.mainCategory, raw.product_type, ...list(raw.supercategories), ...list(raw.tags)].map(text).join(' ').toLowerCase();
  if (/(?:^|[\s_/-])(kids?|babies|baby_(?:girl|boy)|toddler|girls|boys|children|newborn|youth)(?:[\s_/-]|$)/.test(taxonomy)) return null;
  if (/(?:^|[\s_/-])(homeware|beauty|cosmetics|toys|gift_card|lingerie|underwear)(?:[\s_/-]|$)/.test(taxonomy)) return null;
  let department = /(?:\bwomens\b|\bwomen\b|ladies|woman)/.test(taxonomy) ? 'women' : /(?:\bmens\b|\bmen\b|man_clothing)/.test(taxonomy) ? 'men' : null;
  // A verified adult collection is evidence; generic keyword searches are not.
  if (!department && context.adultCollection === true) department = context.department;
  if (!department || (context.department && context.department !== department)) return null;
  if (!context.adultCollection && ![raw.isNewProduct, raw.newArrival, raw.isNew, raw.newProduct].some(v => v === true) && !/\bnew[\s_-]*arrivals?\b/i.test(taxonomy)) return null;

  const id = String(raw.id || raw.productId || raw.articleCode || '');
  const title = text(raw.title || raw.productName || raw.name);
  const pricing = raw.pricing || raw.price;
  const price = Number(ssense ? (raw.isSale && Number(raw.salePrice)>0 ? raw.salePrice : raw.regularPrice) : pricing?.current?.value ?? pricing?.current ?? pricing?.value ?? pricing);
  if (!id || !title || !Number.isFinite(price) || price <= 0) return null;
  const suppliedCurrency = raw.currency || pricing?.currency;
  const formatted = String(raw.formattedPrice || '');
  const currency = suppliedCurrency || (context.country === 'CA' && /(?:CAD|C\$)/i.test(formatted) ? 'CAD' : context.country === 'US' ? 'USD' : null);
  if (currency !== (context.country === 'CA' ? 'CAD' : 'USD')) return null;
  const attrs = Object.fromEntries(list(raw.attributes).map(a => [a.label, a.value]));
  const currentColor = text(attrs.color || raw.colorName || raw.color || (asos ? list(raw.variants)[0]?.colour : '') || list(raw.colors)[0] || (ssense ? raw.description?.match(/Supplier colou?r:\s*([^\r\n]+)/i)?.[1] : ''));
  const media = list(raw.media?.images);
  const primaryColour = media[0]?.colourWayId;
  const gallery = fn ? list(raw.image_urls) : [raw.imageProductSrc, raw.imageModelSrc, raw.imageUrl,raw.image, ...list(raw.imageUrls), ...list(raw.galleryImages), ...list(raw.images).map(x => typeof x === 'string' ? x : x.url),...media.filter(x=>!primaryColour || !x.colourWayId || x.colourWayId===primaryColour).map(x=>x.url)];
  const images = unique(gallery.map(u => allowedUrl(typeof u==='string' && u.startsWith('images.asos-media.com/') ? 'https://'+u : u, imageHosts))).slice(0, 16);
  if (!images.length || raw.is_placeholder_image === true) return null;
  let url = fn && raw.handle ? `https://www.fashionnova.com/${context.country === 'CA' ? 'en-ca/' : ''}products/${raw.handle}` : raw.productUrl || raw.url || raw.listing_url;
  url = allowedUrl(url, productHosts);
  if (!url) return null;
  const parsed = new URL(url); parsed.pathname = parsed.pathname.replace(/\/{2,}/g, '/'); url = parsed.href;
  if (context.retailer==='hm' && !url.includes(context.country === 'CA' ? '/en_ca/' : '/en_us/')) return null;
  const details = list(raw.details).filter(x => typeof x === 'string').map(text).filter(Boolean);
  const suppliedDescription = text(raw.description || raw.pdpDescription || (raw.details && !Array.isArray(raw.details) ? raw.details.description : '') || raw.description_html || (asos ? [raw.info?.productDetails,raw.info?.aboutMe,raw.info?.sizeAndFit].filter(Boolean).join('\n') : ''));
  const description = details.length ? details.join('\n') : suppliedDescription && suppliedDescription !== title ? suppliedDescription : undefined;
  const sizes = fn ? list(raw.variants).filter(v => v.available_for_sale === true).map(v => text(v.title)) : asos ? list(raw.variants).filter(v=>v.isInStock===true || v.pricing?.isInStock===true).map(v=>text(v.size)) : typeof raw.sizes==='string' ? raw.sizes.split('; ').filter(v=>!v.includes('out-of-stock')).map(v=>v.split(':')[0]) : list(raw.availableSizes).length ? raw.availableSizes.map(text) : list(raw.sizes).map(v => text(typeof v === 'string' ? v : v.name || v.size));
  if (sizes.some(s => /(?:\b\d{1,2}\s*(?:M|Y|months?|years?)\b|\b(?:baby|toddler|kids)\b)/i.test(s))) return null;
  const colors = unique((fn ? list(raw.color_variants).map(v => text(v.color_name)) : [...list(raw.swatchColorNames), ...list(raw.colors).filter(x => typeof x === 'string'), currentColor]).map(text));
  const unavailable = raw.available_for_sale === false || raw.availableForSale === false || raw.inStock === false || /^(?:out.of.stock|sold.out)$/i.test(String(raw.stockState || ''));
  if (unavailable) return null;
  const material = text(raw.composition || raw.materialComposition || raw.material || raw.info?.aboutMe || (raw.details && !Array.isArray(raw.details) ? raw.details.composition : ''));
  const merchant = fn ? 'Fashion Nova' : asos ? 'ASOS' : ssense ? 'SSENSE' : 'H&M';
  const stableId = 'apify_' + createHash('sha256').update(`${context.retailer}:${context.country}:${id}`).digest('hex').slice(0, 24);
  return {
    id: stableId, productId: id, title, brand: text(raw.vendor || raw.brandName || raw.brand) || merchant,
    merchant, siteName: merchant,
    image: images[0], originalImageUrl: images[0], url, price: `${currency} $${price.toFixed(2)}`, priceNumeric: price,
    description, source: 'apify_catalog', provider: 'apify', genderSignal: department,
    enriched: true, enrichedData: { images, sizes: unique(sizes), colors, features: [], specifications: Object.fromEntries([['Color', currentColor], ['Material', material], ['Market', context.country], ['Currency', currency]].filter(([,v]) => v)), availability: 'Reported available' },
    catalog: { adult: true, department, country: context.country, currency, currentColor, collectedAt: context.collectedAt, retailer: context.retailer, sourceCollection: context.sourceUrl || '', descriptionSource: description ? 'retailer' : 'not_provided' },
  };
}

function buildCatalogStreams(products, pageSize = 20) {
  const uniqueProducts = [...new Map(products.map(p => [p.id, p])).values()];
  const streams = {};
  for (const country of ['US', 'CA']) for (const department of ['men', 'women', 'all']) {
    // Interleave retailers while retaining the retailer's new-arrival ordering.
    const groups = new Map();
    for (const product of uniqueProducts.filter(p => p.catalog.country === country && (department === 'all' || p.catalog.department === department))) {
      const key = `${product.catalog.retailer}:${product.catalog.department}`;
      if (!groups.has(key)) groups.set(key, []); groups.get(key).push(product);
    }
    const ordered = [];
    const seenStyles = new Set();
    for (let i = 0; [...groups.values()].some(g => g[i]); i++) for (const group of groups.values()) {
      const product = group[i]; if (!product) continue;
      const style = product.catalog.retailer + ':' + product.title.replace(/\s+-\s+[^-]+$/, '').toLowerCase();
      if (seenStyles.has(style)) continue;
      seenStyles.add(style); ordered.push(product);
    }
    const pages = []; for (let i = 0; i < ordered.length; i += pageSize) pages.push(ordered.slice(i, i + pageSize));
    streams[`${country}:${department}`] = { products: ordered, pages };
  }
  return streams;
}
module.exports = { normalizeNewArrival, buildCatalogStreams };
