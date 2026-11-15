#!/usr/bin/env python3
"""Resumable US product-detail validation for the published retailer link queues.

Run discovery first. No Apify, accounts, proxies, publication or mobile credentials.
Each retailer has a separate stop flag; access/rate limits halt that retailer.
"""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import threading
from urllib.parse import urlencode, urlsplit, parse_qs

from catalog_integrations import Transport, save, now, classify
from catalog_product_sources import normalize_remix_product, extract, remix_product, Document

BASES = {'plt':'prettylittlething', 'boohoo':'boohoo', 'gap':'gap',
         'prada':'prada', 'miumiu':'miumiu', 'houseofcb':'houseofcb'}


def queue_for(store, root):
    key = store+'-us' if store in ('gap','prada','miumiu') else store
    links = json.loads((root/'discovery'/key/'product-links.json').read_text())
    if store in ('plt', 'boohoo'):
        brand = BASES[store]
        links = [u for u in links if '/product/'+brand+'-' in u or
                 store == 'plt' and re.search(r'_plt\d+', u, re.I)]
    # Preserve every color URL. A ?colour= URL is not merely a tracking duplicate.
    return sorted(set(links))


def run(store, root, workers=2, run_id='initial-full'):
    urls = queue_for(store, root)
    folder = root/store/'US'/run_id
    folder.mkdir(parents=True, exist_ok=True)
    save(folder/'queue.json', urls)
    transport = Transport(folder)
    stop = threading.Event()
    counts = dict(queued=len(urls), processed=0, extracted=0, adultClothing=0,
                  unavailablePages=0, excludedPages=0, failures=0, variantCount=0, unknownStockVariants=0,
                  unknownPriceVariants=0, requestedColorMismatches=0)
    failures = []
    started = now()

    def status(state='running'):
        report = dict(store=store, market='US', run=run_id, state=state, startedAt=started,
            checkedAt=now(), **counts, sourceCoverage='Published retailer product queues; marketplace stores restricted to own labels; Gap includes all ages until detail classification; House of CB includes product-like sitemap URLs with navigation exclusions',
            paginationComplete=True, productTraversalComplete=counts['processed']==counts['queued'],
            productionReady=False, failureSamples=failures[-30:], apifySpendUSD=0,
            limitations=['Published sitemap coverage, not undisclosed retailer inventory.',
                'Only US offers validated by this job; Canada is separate.',
                'Refresh reliability requires another fresh pass and longer observation.',
                'Product-level stock never fills missing variant stock.'])
        save(folder/'report.json', report)
        return report

    def process(url):
        key = hashlib.sha256(url.encode()).hexdigest()[:24]
        dest = folder/'products'/(key+'.json')
        if dest.exists():
            prior = json.loads(dest.read_text())
            if prior.get('result')=='extracted' and prior.get('product',{}).get('classification')=='unclassified':
                p=prior['product'];updated=classify(dict(title=p.get('title','')))
                if updated!='unclassified':
                    p['classification']=updated
                    save(dest,prior)
            needs_enrichment=prior.get('result')=='extracted' and (
                store=='gap' and not prior.get('product',{}).get('images') or
                prior.get('product',{}).get('requestedColorMismatch'))
            if prior.get('result') in ('extracted', 'unavailable', 'excluded') and not needs_enrichment:
                return prior
        if stop.is_set():
            return None
        try:
            if store in ('plt', 'boohoo'):
                endpoint = url + ('&' if '?' in url else '?')+urlencode({'_data':'routes/($locale)/product/$slug'})
                response = transport.get(endpoint)
                try:
                    payload = response.json()
                except ValueError:
                    source = response.text if 'window.__remixContext = ' in response.text else transport.get(url).text
                    payload = dict(product=remix_product(Document(source)))
                if not payload.get('product'):
                    raise ValueError('Product loader returned no product')
                product = normalize_remix_product(payload['product'], url)
                attrs = payload['product']['variants'][0]['attributes']
                kind = attrs.get('categoryTaxonomy', '')
                # Department and taxonomy are retailer-reported, not AI-inferred.
                product['classification'] = classify(dict(title=product['title'], product_type=kind))
                if attrs.get('department') not in ('Clothing', 'Swimwear', None, ''):
                    product['classification'] = 'non-clothing-or-underwear'
                query_color = parse_qs(urlsplit(url).query).get('colour', [None])[0]
                colors = {str(v.get(field) or '').casefold() for v in product['variants'] for field in ['color','colorCode']}
                if query_color and query_color.casefold() not in colors:
                    product['requestedColorMismatch'] = dict(requested=query_color, returned=sorted(colors))
                for variant in product['variants']:
                    if variant.get('currency') not in ('USD', None):
                        raise ValueError('Wrong US currency')
                    if variant.get('reportedMarket') not in ('us', 'US', None):
                        raise ValueError('Wrong reported offer market')
                product['allReturnedVariantsHaveStock'] = all(isinstance(v.get('available'), bool) for v in product['variants'])
            elif store == 'gap':
                source = transport.get(url).text
                product = extract('gap', source, url)
                hierarchies = [str(s.get('merchandise_hierarchy', '')) for s in product['styleFacts'].values()]
                product['classification'] = classify(dict(title=product['title'], product_type=' '.join(hierarchies)))
                if not product['variants'] or any(v.get('currency') != 'USD' for v in product['variants']):
                    raise ValueError('Missing variants or wrong currency')
            else:
                source = transport.get(url).text
                if store=='houseofcb' and 'rawVariants' not in source and not re.search(r'"@type"\s*:\s*"Product"',source):
                    result=dict(result='excluded',sourceURL=url,checkedAt=now(),reason='Public sitemap navigation page, not a product')
                    save(dest,result)
                    return result
                product = extract(store, source, url)
                product['classification'] = classify(dict(title=product['title']))
                # Inventory gaps remain explicit; collection does not imply validation.
                product['validationHold'] = 'Size-level stock missing in published product state'
                if store == 'houseofcb' and product.get('currency') != 'USD':
                    raise ValueError('Wrong storefront display currency')
            result = dict(result='extracted', sourceURL=url, collectedAt=now(), product=product)
        except Exception as exc:
            message = str(exc)
            if 'Access/rate limit' in message:
                stop.set()
            if '404 Client Error' in message or '410 Client Error' in message:
                result = dict(result='unavailable', sourceURL=url, checkedAt=now(), reason=message)
            else:
                result = dict(result='failed', sourceURL=url, checkedAt=now(), error=message)
        save(dest, result)
        return result

    status()
    # map preserves source order; only workers requests can be in flight at a time.
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for result in pool.map(process, urls):
            if result is None:
                continue
            counts['processed'] += 1
            if result['result'] == 'extracted':
                p = result['product']
                counts['extracted'] += 1
                counts['adultClothing'] += p['classification']=='adult-clothing'
                counts['variantCount'] += len(p['variants'])
                counts['unknownStockVariants'] += sum(not isinstance(v.get('available'), bool) for v in p['variants'])
                counts['unknownPriceVariants'] += sum(v.get('price') is None or not v.get('currency') for v in p['variants'])
                counts['requestedColorMismatches'] += bool(p.get('requestedColorMismatch'))
            elif result['result'] == 'unavailable':
                counts['unavailablePages'] += 1
            elif result['result'] == 'excluded':
                counts['excludedPages'] += 1
            else:
                counts['failures'] += 1
                failures.append(result)
            if counts['processed'] % 25 == 0:
                status()
                print(json.dumps(dict(store=store, **counts)), flush=True)
    final = status('access-limited' if stop.is_set() else 'traversed')
    if final['productTraversalComplete'] and not any(counts[k] for k in
        ['failures','unknownStockVariants','unknownPriceVariants','requestedColorMismatches']):
        save(folder.parent/'latest-traversed.json', dict(run=run_id, path=str(folder), checkedAt=now()))
    print(json.dumps(final), flush=True)
    return final


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stores', nargs='+', choices=list(BASES), default=list(BASES))
    parser.add_argument('--root', type=Path, default=Path('output/catalog-integration-2026-11-15'))
    parser.add_argument('--workers-per-store', type=int, default=2)
    parser.add_argument('--run-id', default='initial-full')
    args = parser.parse_args()
    if not 1 <= args.workers_per_store <= 3:
        parser.error('Use 1–3 workers per retailer')
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(args.stores)) as pool:
        list(pool.map(lambda store:run(store, args.root, args.workers_per_store, args.run_id), args.stores))


if __name__ == '__main__':
    main()
