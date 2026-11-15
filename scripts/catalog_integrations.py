#!/usr/bin/env python3
"""Local, resumable public catalog validation. Never publishes or uses paid APIs.

Stock is the retailer's reported online orderability, not warehouse quantity.
An incomplete refresh never replaces the last completed snapshot.
"""
import argparse
import concurrent.futures
import datetime
from decimal import Decimal
import hashlib
import html
import json
from pathlib import Path
import re
import threading
import time
from urllib.parse import urljoin, urlsplit
import xml.etree.ElementTree as ET

import requests

SHOPIFY = {'meshki': 'https://www.meshki.us', 'ohpolly': 'https://us.ohpolly.com'}
LOCAL = threading.local()
LOCK = threading.Lock()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(data, indent=2))
    tmp.replace(path)


def text(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', value or ''))).strip()


class Transport:
    def __init__(self, root):
        self.root = Path(root)

    def get(self, url):
        if urlsplit(url).scheme != 'https':
            raise ValueError('HTTPS required')
        if not hasattr(LOCAL, 'session'):
            LOCAL.session = requests.Session()
        for attempt in range(3):
            started = time.monotonic()
            try:
                response = LOCAL.session.get(url, timeout=(10, 40), headers={
                    'User-Agent': 'GlookCatalogResearch/1.0',
                    'Accept-Language': 'en-US,en;q=0.9', 'Cache-Control':'no-cache'})
                event = dict(at=now(), url=url, status=response.status_code,
                             bytes=len(response.content), seconds=round(time.monotonic()-started, 2),
                             responseDate=response.headers.get('Date'), age=response.headers.get('Age'),
                             etag=response.headers.get('ETag'))
                with LOCK:
                    self.root.mkdir(parents=True, exist_ok=True)
                    with (self.root / 'requests.jsonl').open('a') as stream:
                        stream.write(json.dumps(event) + '\n')
                if response.status_code in (401, 403, 429):
                    raise ValueError('Access/rate limit: HTTP ' + str(response.status_code))
                if response.headers.get('x-amzn-waf-action', '').lower() == 'challenge':
                    raise ValueError('Access/rate limit: storefront verification challenge')
                if response.status_code >= 500 and attempt < 2:
                    time.sleep(1 + attempt)
                    continue
                response.raise_for_status()
                response.encoding = 'utf-8'
                if 'bm-verify=' in response.text[:15000] or '/interstitial/ic.html' in response.text[:15000]:
                    raise ValueError('Access/rate limit: verification page, not product data')
                time.sleep(.25)
                return response
            except (requests.Timeout, requests.ConnectionError):
                if attempt == 2:
                    raise
                time.sleep(1 + attempt)
        raise RuntimeError('Retries exhausted')


def classify(product):
    """Conservative classification, retaining exclusions for review."""
    title = product.get('title', product.get('name', ''))
    kind = product.get('product_type', '')
    tags = product.get('tags', [])
    tags = ' '.join(tags) if isinstance(tags, list) else tags
    age_text = re.sub(r'\bbaby\s+(pink|blue)\b', '', kind+' '+title, flags=re.I)
    if re.search(r'\b(kids?|baby|babies|toddler|children|boys?|girls?)\b', age_text, re.I):
        return 'children'
    if re.search(r'\b(gift cards?|shoes?|heels?|boots?|earrings?|necklaces?|bracelets?|bags?|socks?|panties|thongs?|briefs?|bras?|underwear|perfume|candles?|accessories)\b', kind+' '+title, re.I):
        return 'non-clothing-or-underwear'
    if re.search(r'\b(dress(?:es)?|sundress(?:es)?|gown|skirt|tops?|shirts?|blouses?|blousons?|sweaters?|cardigans?|knitwear|hoodies?|sweatshirts?|pants?|trousers?|jeans|shorts?|jackets?|coats?|blazers?|waistcoats?|rompers?|playsuits?|jumpsuits?|bodysuits?|leggings?|sets?|swimwear|swimsuits?|bikinis?|corsets?|bustiers?|boleros?|shrugs?|vests?|bottoms?|tanks?|tees?|t-shirts?)\b', kind+' '+title, re.I):
        return 'adult-clothing'
    return 'unclassified'


def normalize_shopify(product, base, currency):
    variants = []
    options = product.get('options', [])
    for raw in product.get('variants', []):
        mapped = {o['name']: raw.get('option' + str(o['position'])) for o in options}
        available = raw.get('available')
        if not isinstance(available, bool):
            raise ValueError('Variant availability missing: ' + str(raw.get('id')))
        price = Decimal(str(raw['price']))
        if price < 0:
            raise ValueError('Negative price')
        variants.append(dict(id=str(raw['id']), sku=raw.get('sku'), options=mapped,
            price=str(price), currency=currency, available=available, quantity=None,
            url=base+'/products/'+product['handle']+'?variant='+str(raw['id']),
            source='public-products-json'))
    if not variants:
        raise ValueError('No variants: ' + str(product.get('id')))
    return dict(id=str(product['id']), title=product['title'],
        url=base+'/products/'+product['handle'], handle=product['handle'],
        classification=classify(product), productType=product.get('product_type'),
        tags=product.get('tags'), description=text(product.get('body_html')),
        options=options, variants=variants,
        images=[dict(url=urljoin(base, im['src']), variantIds=[str(v) for v in im.get('variant_ids', [])],
                     alt=im.get('alt')) for im in product.get('images', [])],
        retailerUpdatedAt=product.get('updated_at'), collectedAt=now(),
        stockMeaning='Retailer-reported online orderability; quantity not exposed')


def collect_pages(fetch, max_pages=1000):
    """Walk through an explicit empty page; reject loops and overlapping IDs."""
    products, pages, fingerprints, ids = [], [], set(), set()
    for page in range(1, max_pages+1):
        batch = fetch(page)
        if not isinstance(batch, list):
            raise ValueError('Catalog response is not a list')
        fingerprint = tuple(str(p['id']) for p in batch)
        if batch and fingerprint in fingerprints:
            raise ValueError('Repeated pagination page: ' + str(page))
        fingerprints.add(fingerprint)
        batch_ids = set(fingerprint)
        if len(batch_ids) != len(batch) or ids.intersection(batch_ids):
            raise ValueError('Duplicate/overlapping product IDs on page ' + str(page))
        pages.append(dict(page=page, count=len(batch), fingerprint=hashlib.sha256(json.dumps(fingerprint).encode()).hexdigest()))
        products.extend(batch)
        ids.update(batch_ids)
        if not batch:
            return products, pages
    raise ValueError('Pagination safety ceiling reached; incomplete, not publishable')


def compare_snapshots(before, after):
    old = {p['id']: p for p in before}
    new = {p['id']: p for p in after}
    # Ignore timestamps and ordering; compare exact variant options, prices and stock.
    def state(p):
        return json.dumps(dict(title=p['title'], description=p['description'], options=p['options'],
            variants=sorted(p['variants'], key=lambda v: v['id']), images=p['images']), sort_keys=True)
    return dict(added=sorted(new.keys()-old.keys()), removed=sorted(old.keys()-new.keys()),
                changed=sorted(k for k in new.keys() & old.keys() if state(new[k]) != state(old[k])))


def shopify_run(store, root, run_id, market='US'):
    base = SHOPIFY[store]
    folder = Path(root)/store/market/run_id
    transport = Transport(folder)
    folder.mkdir(parents=True, exist_ok=True)
    report = dict(store=store, market=market, run=run_id, startedAt=now(), complete=False, apifySpendUSD=0)
    try:
        # Select market through the retailer-published anonymous country form.
        # Isolate cookies between stores/markets; never reuse a user shopping session.
        LOCAL.session = requests.Session()
        region = LOCAL.session.post(base+'/localization', data={'form_type':'localization',
            '_method':'put', 'return_to':'/', 'country_code':market},
            headers={'User-Agent':'GlookCatalogResearch/1.0'}, timeout=(10,40))
        region.raise_for_status()
        meta = transport.get(base+'/meta.json').json()
        currency = transport.get(base+'/cart.js').json()['currency']
        if currency != {'US':'USD', 'CA':'CAD'}[market]:
            raise ValueError('Selected market currency not confirmed: '+market+' '+currency)
        save(folder/'currency.json', dict(baseCurrency=meta['currency'], selectedMarket=market,
            storefrontPresentmentCurrency=currency, localizationHTTP=region.status_code))
        def fetch(page):
            data = transport.get(base+f'/products.json?limit=250&page={page}').json()
            if 'products' not in data:
                raise ValueError('Missing products array')
            save(folder/'pages'/f'{page}.json', data)
            print(json.dumps(dict(store=store, market=market, run=run_id, page=page, count=len(data['products']))), flush=True)
            return data['products']
        raw, pages = collect_pages(fetch)
        if not raw:
            raise ValueError('Empty catalog refresh; preserving previous snapshot')
        normalized = [normalize_shopify(p, base, currency) for p in raw]
        save(folder/'products.json', normalized)
        save(folder/'pagination.json', pages)
        # Explicitly cross-check representative variants against the same storefront
        # with a supported currency parameter rather than mixing CAD presentment/USD base.
        checks = []
        selected = [p for p in normalized if p['classification']=='adult-clothing']
        if not selected:
            raise ValueError('No adult clothing classified; preserving previous snapshot')
        sample_indices = sorted({0, len(selected)//2, len(selected)-1}) if selected else []
        for index in sample_indices:
            product = selected[index]
            live = transport.get(product['url']+'.js').json()
            by_id = {str(v['id']): v for v in live['variants']}
            observed = []
            for v in product['variants']:
                other = by_id.get(v['id'])
                observed.append(dict(id=v['id'], exists=other is not None,
                    priceMatches=other is not None and Decimal(str(other['price']))/100 == Decimal(v['price']),
                    stockMatches=other is not None and other.get('available') == v['available']))
            same_ids = set(by_id) == {v['id'] for v in product['variants']}
            checks.append(dict(id=product['id'], url=product['url'], checks=observed,
                allVariantIDsMatch=same_ids,
                passCheck=same_ids and all(v['exists'] and v['priceMatches'] and v['stockMatches'] for v in observed)))
        save(folder/'cross-checks.json', checks)
        counts = {}
        for p in normalized:
            counts[p['classification']] = counts.get(p['classification'], 0)+1
        report.update(complete=True, paginationComplete=True, productCount=len(normalized),
            adultClothingCount=len(selected), classifications=counts, currency=currency,
            dataPages=len(pages)-1, terminalEmptyPage=pages[-1]['page'],
            variantCount=sum(len(p['variants']) for p in selected),
            reportedAvailableVariants=sum(v['available'] for p in selected for v in p['variants']),
            reportedUnavailableVariants=sum(not v['available'] for p in selected for v in p['variants']),
            imageURLCount=sum(len(p['images']) for p in selected),
            crossChecksPassed=all(c['passCheck'] for c in checks),
            productionReady=False,
            limitations=['All returned options and orderability collected. Warehouse quantities not exposed.',
                'Separate color products are retained separately; style/color family completeness is not independently proven.',
                'All catalog photo URLs retained; full-catalog image downloads not performed.',
                'Market selected in an isolated anonymous session and checked against cart currency.',
                'Repeated same-session runs do not establish multi-day refresh reliability.'])
        # Commit only a fully traversed snapshot. Readers must also inspect validation gates.
        previous_pointer = Path(root)/store/market/'latest-complete.json'
        safe_size = True
        if previous_pointer.exists():
            previous = json.loads(previous_pointer.read_text())
            previous_report = Path(previous['path'])/'report.json'
            if previous_report.exists():
                old_count = json.loads(previous_report.read_text()).get('adultClothingCount', 0)
                safe_size = not old_count or len(selected) >= old_count*.7
        report['refreshSizeGuardPassed'] = safe_size
        if report['crossChecksPassed'] and safe_size:
            save(Path(root)/store/market/'latest-complete.json', dict(run=run_id, path=str(folder), completedAt=now()))
    except Exception as exc:
        report.update(error=str(exc), productionReady=False)
    report['finishedAt'] = now()
    save(folder/'report.json', report)
    print(json.dumps(report), flush=True)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stores', nargs='+', choices=list(SHOPIFY), default=list(SHOPIFY))
    parser.add_argument('--root', default='output/catalog-integration-2026-11-15')
    parser.add_argument('--passes', type=int, default=2)
    parser.add_argument('--markets', nargs='+', choices=['US', 'CA'], default=['US', 'CA'])
    args = parser.parse_args()
    if args.passes < 1:
        parser.error('--passes must be positive')
    reports = []
    for number in range(1, args.passes+1):
        run_id = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+f'-pass{number}'
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            batch = list(pool.map(lambda job: shopify_run(job[0], args.root, run_id, job[1]),
                [(store, market) for store in args.stores for market in args.markets]))
        reports.extend(batch)
    comparisons = []
    for store in args.stores:
        for market in args.markets:
            good = [r for r in reports if r['store']==store and r['market']==market and r['complete']]
            if len(good)>=2:
                before, after = good[-2:]
                load = lambda r: json.loads((Path(args.root)/store/market/r['run']/'products.json').read_text())
                comparisons.append(dict(store=store, market=market, before=before['run'], after=after['run'],
                    **compare_snapshots(load(before), load(after))))
    save(Path(args.root)/'bulk-report.json', dict(reports=reports, comparisons=comparisons,
        sameSessionRepeatOnly=True, apifySpendUSD=0, published=False))


if __name__ == '__main__':
    main()
