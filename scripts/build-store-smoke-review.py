"""Normalize the two saved Fashion Nova smoke samples and verify their photos."""
import io
import json
from pathlib import Path
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image

ROOT = Path('output/direct-store-smoke-test-2026-11-14')

class Page(HTMLParser):
    def __init__(self):
        super().__init__(); self.images = []; self.text = []; self.skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'): self.skip += 1
        if tag == 'img': self.images.append(dict(attrs))
    def handle_endtag(self, tag):
        if tag in ('script', 'style'): self.skip = max(0, self.skip - 1)
    def handle_data(self, data):
        if not self.skip and data.strip(): self.text.append(data.strip())

def main():
    products = []
    for department, color, slug in [
        ('men', 'Taupe', 'studio-tweed-wide-leg-trouser'),
        ('women', 'Black', 'nokia-snatched-straight-leg-jumpsuit'),
    ]:
        structured = json.loads((ROOT / f'fn-{department}-product-structured.json').read_text())
        group = next(x for x in structured if x.get('@type') == 'ProductGroup')
        page = Page(); page.feed((ROOT / f'fn-{department}-product.html').read_text())
        start = page.text.index('Product Details') + 1
        end = page.text.index('Material', start)
        variants = group['hasVariant']
        selected = [v for v in variants if v['color'].casefold() == color.casefold()]
        assert selected
        urls = []; seen = set()
        for img in page.images:
            alt = img.get('alt', '').casefold()
            url = img.get('src', '')
            key = urlsplit(url).path
            if group['name'].casefold() in alt and color.casefold() in alt and url.startswith('https://cdn.shopify.com/') and key not in seen:
                urls.append(url); seen.add(key)
        assert urls
        product = dict(retailer='Fashion Nova', name=group['name'], department=department,
            url=f'https://www.fashionnova.com/en-ca/products/{slug}?color={color.lower()}',
            market='CA', color=color, colors=sorted({v['color'] for v in variants}),
            description=page.text[start:end], material=group.get('material'),
            sizes=[dict(size=v['size']['name'], price=v['offers']['price'],
                currency=v['offers']['priceCurrency'], availability=v['offers']['availability'],
                url=v['offers']['url'], sku=v.get('sku')) for v in selected],
            sourceImages=urls, images=[])
        folder = ROOT / 'images' / department; folder.mkdir(parents=True, exist_ok=True)
        def download(pair):
            i, url = pair
            response = requests.get(url, timeout=30); response.raise_for_status()
            image = Image.open(io.BytesIO(response.content)); image.load()
            path = folder / f'{i + 1:02}.jpg'
            image.convert('RGB').save(path, quality=90)
            return dict(source=url, path=str(path.relative_to(ROOT)), width=image.width, height=image.height)
        with ThreadPoolExecutor(max_workers=3) as pool:
            product['images'] = list(pool.map(download, enumerate(urls)))
        products.append(product)
    (ROOT / 'products.json').write_text(json.dumps(products, indent=2))
    probes = [json.loads(p.read_text()) for p in sorted(ROOT.glob('*-probe.json'))]
    report = dict(date='2026-11-14', apifySpendUSD=0, scope='Two Fashion Nova products; H&M and Zara access probes only',
        downloadedImages=sum(len(p['images']) for p in products), fashionNovaProducts=len(products),
        limitations=['Fashion Nova offers observed in CAD for Canada; US offers not validated.',
            'Two products do not establish full collection coverage or refresh reliability.',
            'H&M and Zara direct listing and product requests returned HTTP 403; no products extracted.',
            'No live app catalog changes or publication.'], probes=probes)
    (ROOT / 'report.json').write_text(json.dumps(report, indent=2))
    cards = []
    for p in products:
        s = p['sizes'][0]
        photos = ''.join(f'<img loading="lazy" src="{escape(i["path"])}" alt="{escape(p["name"])} — {escape(p["color"])}">' for i in p['images'])
        cards.append(f'''<article><div class="photos">{photos}</div><section><small>{escape(p['department'].upper())} · FASHION NOVA · CANADA</small><h2>{escape(p['name'])}</h2><p class="price">{escape(s['currency'])} {escape(s['price'])}</p><p>Shown: {escape(p['color'])} · Colors: {escape(', '.join(p['colors']))}</p><p>Sizes: {escape(', '.join(v['size'] for v in p['sizes']))}</p><a href="{escape(p['url'])}" target="_blank" rel="noopener noreferrer">Shop exact product ↗</a><details><summary>Retailer details & size availability</summary><ul>{''.join('<li>'+escape(d)+'</li>' for d in p['description'])}</ul><p>{escape('; '.join(v['size']+': '+v['availability'].rsplit('/',1)[-1] for v in p['sizes']))}</p></details></section></article>''')
    html = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Glook · Direct store test</title><style>body{margin:0;background:#f7f5f0;color:#20221e;font:16px system-ui}main{max-width:1100px;margin:auto;padding:48px 24px}small{letter-spacing:.12em;font-size:11px}h1{font:54px Georgia;margin:20px 0}h2{font:30px Georgia}.intro{max-width:700px;line-height:1.7}.results{padding:22px 0;border-block:1px solid #ccc;margin:30px 0;line-height:1.9}article{background:#fff;margin:30px 0}section{padding:28px}.photos{display:flex;overflow-x:auto;gap:4px;scroll-snap-type:x mandatory}.photos img{width:340px;max-width:84vw;object-fit:cover;scroll-snap-align:start}.price{font-size:22px}a{color:inherit;text-underline-offset:5px}details{margin-top:24px;line-height:1.7}footer{font-size:13px;color:#565a54;line-height:1.8}</style><main><small>GLOOK / RETAILER LAB / 14 NOV 2026</small><h1>One more store, verified.</h1><p class="intro">A small direct collection test: one men’s item and one women’s item from Fashion Nova, with original product galleries, Canadian prices, sizes, colors and shopping links. Swipe each gallery to inspect the photos.</p><div class="results"><b>Fashion Nova</b> — Passed this two-product test.<br><b>H&M</b> — Direct requests blocked (HTTP 403).<br><b>Zara</b> — Direct requests blocked (HTTP 403).</div>''' + ''.join(cards) + '''<footer>Apify spending: $0. Source prices and availability are a dated snapshot, not a live stock guarantee. Canadian offers only in this test. Full collection pagination and repeat-run reliability have not been validated for Fashion Nova. These samples have not been published in the app.<br><a href="products.json">Product data</a> · <a href="report.json">Request evidence</a></footer></main></html>'''
    (ROOT / 'index.html').write_text(html)
    (ROOT / 'REPORT.md').write_text(f'''# Direct retailer smoke test — 2026-11-14

Fashion Nova: two adult products passed, one men's and one women's. {report['downloadedImages']} selected-color photographs downloaded and decoded with Pillow. Product details, material, color options, size-specific CAD prices and stock indicators, and exact shopping URLs are saved in products.json. Prices are Canadian offers as actually served, not converted to USD.

H&M and Zara: direct collection, product page and product-page ajax probes returned HTTP 403. No data has been fabricated or imported from prior paid runs.

Apify usage and spend: zero. No live catalog or app changes.

This is a smoke test, not a validated full-catalog connector. US prices, full Fashion Nova pagination and ongoing reliability remain untested. Open index.html to review the samples.
''')
    print(json.dumps({k:v for k,v in report.items() if k != 'probes'}, indent=2))

if __name__ == '__main__': main()
