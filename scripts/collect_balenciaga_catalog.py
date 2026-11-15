#!/usr/bin/env python3
"""Validate full published Balenciaga clothing queues through public size selectors."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import threading
from urllib.parse import urljoin
from catalog_integrations import Transport, save, now
from catalog_product_sources import Document, extract_balenciaga

ACCESSORY = re.compile(r'/(?:[^/]*-)?(?:tie|ear-muffs|headband|scarf|towel|hood)-(?:black|violet|white|grey|pink)|/(?:techwear|knit)-hood-', re.I)


def normalize_model(model, item, market, known):
    attrs = {a['id']:a for a in model.get('variationAttributes',[])}
    sizes = attrs.get('size',{}).get('values',[])
    colors = attrs.get('color',{}).get('values',[])
    price = model['price']['sales']
    if not price or price['currency'] != ('USD' if market=='US' else 'CAD'):
        raise ValueError('Market price not verified')
    variants = [dict(id=v.get('variationID'),size=v['displayValue'],
        color=attrs.get('color',{}).get('selectedValue'),available=v.get('selectable'),
        preorderable=v.get('preorderable'),backorderable=v.get('backorderable'),
        notifyOnly=v.get('isBackInStock'),url=v.get('url'),reportedQuantity=None)
        for v in sizes]
    missing = [v.get('variationGroupID') for v in colors if v.get('variationGroupID')
        and v['variationGroupID'] not in known and v.get('isProductCountryIncluded') is not False
        and v.get('isEcomAssortment') is not False and v.get('isSellableOnline') is not False]
    return dict(id=item['id'],ok=True,url=item['url'],department=item.get('department'),
        title=item.get('title') or model.get('productCompleteTitle'),
        description=model.get('longDescription') or item.get('description'),
        details=model.get('shortDescription'),price=price,country=market,variants=variants,colors=colors,
        unlistedColorGroupIDs=missing,images=model.get('images'),
        source='public size selector variation response',collectedAt=now(),
        allSizeStockReported=bool(variants) and all(isinstance(v['available'],bool) for v in variants),
        stockMeaning='Retailer-reported size orderability; preorder and backorder kept separate; not warehouse quantity')


def run(root, market, run_id):
    folder=root/'balenciaga'/market/run_id
    folder.mkdir(parents=True,exist_ok=True)
    t=Transport(folder)
    discovery=json.loads((root/'discovery'/('balenciaga-'+market.lower())/'products.json').read_text())
    save(folder/'discovery.json',discovery)
    known={x['id'] for x in discovery}
    stop=threading.Event();results=[];started=now()

    def process(item):
        dest=folder/'products'/(item['id']+'.json')
        if ACCESSORY.search(item['url']):
            out=dict(id=item['id'],url=item['url'],ok=True,excluded=True,reason='Non-clothing accessory in ready-to-wear listing')
            save(dest,out)
            return out
        if dest.exists():
            old=json.loads(dest.read_text())
            if old.get('ok'):
                return old
        if stop.is_set():
            return dict(id=item['id'],url=item['url'],ok=False,error='Stopped after access/rate limit')
        try:
            response=t.get(item['url'])
            parsed=extract_balenciaga(Document(response.text),response.url)
            selector=next((v['variationURL'] for v in parsed['variants'] if v.get('variationURL')),None)
            if not selector:
                raise ValueError('No published size-selector URL; cannot validate SKU stock')
            model=t.get(selector).json()['product']
            out=normalize_model(model,dict(item,title=parsed['title'],description=parsed['description']),market,known)
        except Exception as exc:
            error=str(exc)
            if 'Access/rate limit' in error:
                stop.set()
            out=dict(id=item['id'],ok=False,url=item['url'],error=error)
        save(dest,out)
        return out

    with ThreadPoolExecutor(max_workers=3) as pool:
        for number,result in enumerate(pool.map(process,discovery),1):
            results.append(result)
            if number%40==0:
                print(json.dumps(dict(store='balenciaga',market=market,processed=number,
                    total=len(discovery),failed=sum(not r['ok'] for r in results))),flush=True)

    # Follow eligible color-selector links that were not present in the category pages.
    seen=set(known)
    index=0
    while index<len(results) and len(seen)<len(known)+1000 and not stop.is_set():
        parent=results[index];index+=1
        if not parent.get('ok') or parent.get('excluded'):
            continue
        for color in parent.get('colors',[]):
            group=color.get('variationGroupID')
            if not group or group in seen or not color.get('url'):
                continue
            if any(color.get(k) is False for k in ['isProductCountryIncluded','isEcomAssortment','isSellableOnline']):
                continue
            seen.add(group)
            dest=folder/'products'/(group+'.json')
            try:
                model=t.get(color['url']).json()['product']
                shopping=urljoin('https://www.balenciaga.com',model['selectedProductUrl'])
                extra=normalize_model(model,dict(id=group,url=shopping,department=parent.get('department')),market,seen)
                extra['colorDiscoveryURL']=color['url']
            except Exception as exc:
                error=str(exc)
                if 'Access/rate limit' in error:
                    stop.set()
                extra=dict(id=group,ok=False,error=error,sourceURL=color['url'])
            save(dest,extra);results.append(extra)

    good=[p for p in results if p['ok'] and not p.get('excluded')]
    all_ids={p['id'] for p in good}
    excluded_ids={p['id'] for p in results if p.get('excluded')}
    eligible={c['variationGroupID'] for p in good for c in p.get('colors',[])
        if c.get('variationGroupID') and not any(c.get(k) is False
        for k in ['isProductCountryIncluded','isEcomAssortment','isSellableOnline'])}
    missing=sorted(eligible-all_ids-excluded_ids)
    report=dict(store='balenciaga',market=market,run=run_id,startedAt=started,finishedAt=now(),
        state='access-limited' if stop.is_set() else 'traversed',discovered=len(discovery),
        productsCollected=len(good),accessoriesExcluded=sum(bool(p.get('excluded')) for p in results),
        failures=[p for p in results if not p['ok']],variants=sum(len(p['variants']) for p in good),
        allSizeStockReported=bool(good) and all(p['allSizeStockReported'] for p in good),
        missingColorGroups=missing,missingDescriptions=sum(not p.get('description') for p in good),
        productionReady=False,apifySpendUSD=0,
        scope='Full published adult ready-to-wear pagination plus eligible linked colors; any failures, inventory gaps or missing colors remain validation holds')
    save(folder/'products.json',good);save(folder/'report.json',report)
    print(json.dumps({k:v for k,v in report.items() if k not in ['failures','missingColorGroups']}),flush=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=Path('output/catalog-integration-2026-11-15'))
    p.add_argument('--run-id',default='pass1')
    p.add_argument('--markets',nargs='+',choices=['US','CA'],default=['US','CA'])
    args=p.parse_args()
    for market in args.markets:
        run(args.root,market,args.run_id)


if __name__=='__main__':
    main()
