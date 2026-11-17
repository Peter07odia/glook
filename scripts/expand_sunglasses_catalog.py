#!/usr/bin/env python3
"""Stage verified adult sunglasses for both departments; never publishes.

Public collection membership/tags establish department. Product-page variant
money establishes currency and price, and media metadata binds the real color.
No budget cutoff, stock/size validation, paid APIs or access-limit retries.
"""
import collections
import concurrent.futures
import hashlib
import json
import re
import threading
from pathlib import Path
from urllib.parse import urljoin

import requests

from catalog_image_quality import gallery
from catalog_product_sources import Document, walk
from catalog_release import normalize, text
from repair_catalog_images import check, usable

ROOT=Path('output/sunglasses-expansion-2026-11-15')
BASES={'quay':'https://www.quay.com','lespecs':'https://lespecs.com','illesteva':'https://illesteva.com','diff':'https://www.diffeyewear.com'}
FILES={'quay':['quay-men-canonical','quay-women-canonical'],'lespecs':['lespecs-all','lespecs-all-2'],'illesteva':['illesteva'],'diff':['diff']}
ADULT_EXCLUSIONS=re.compile(r'\b(?:kids?|children|babies|baby|boys?|girls?|youth|junior|toddlers?)\b',re.I)


def read(name):return json.loads((ROOT/name).read_text())
def save(name,data):(ROOT/name).write_text(json.dumps(data,indent=2))
def color_key(value):return re.sub(r'[^a-z0-9]','',str(value or '').lower())


def departments(store,product,membership=()):
    tags={str(t).lower() for t in product.get('tags',[])}
    result=set(membership)
    if tags.intersection({'unisex','gender:uni-sex','gender:unisex'}):result.update(('men','women'))
    if tags.intersection({'men','male','gender:male'}):result.add('men')
    if tags.intersection({'women','female','gender:female'}):result.add('women')
    return sorted(result)


def eligible(store,p):
    if ADULT_EXCLUSIONS.search(p['title']+' '+p['product_type']):return False
    tags={t.lower() for t in p.get('tags',[])}
    if 'kids:1' in tags:return False
    if re.search(r'optical|blue light|reading|readers',p['product_type'],re.I):return False
    if store=='lespecs':return 'class:sunglasses' in tags
    return p['product_type'].lower()=='sunglasses' or 'sunglasses' in tags or 'sunglasses' in p['title'].lower()


def product_state(source,product_id):
    states=[]
    pattern=r'\{\s*"id"\s*:\s*"?'+str(product_id)+r'"?\s*,'
    for match in re.finditer(pattern,source):
        try:
            value,_=json.JSONDecoder().raw_decode(source[match.start():])
            if isinstance(value.get('variants'),list):states.append(value)
        except ValueError:pass
    rich=next((p for p in states if p.get('media')),None)
    if not rich:raise ValueError('Missing full product media state')
    money={}
    for state in states:
        for variant in state['variants']:
            if isinstance(variant.get('price'),dict) and variant['price'].get('currencyCode') in ('USD','CAD'):
                money[str(variant['id'])]=variant['price']
    if not money:raise ValueError('Missing explicit selected-variant currency')
    # Cart.js / og:price can still report the base currency after regional
    # conversion. Require the variant money and Product schema to agree.
    currencies=set()
    for attrs,script in Document(source).scripts:
        if attrs.get('type')!='application/ld+json':continue
        try:
            for obj in walk(json.loads(script)):
                if isinstance(obj,dict) and obj.get('@type') in ('Product','ProductGroup'):
                    offers=obj.get('offers',[])
                    if isinstance(offers,dict):offers=[offers]
                    currencies.update(o.get('priceCurrency') for o in offers if isinstance(o,dict) and o.get('priceCurrency'))
        except ValueError:pass
    if len(currencies)!=1:raise ValueError('Ambiguous product-page currency')
    currency=next(iter(currencies))
    if currency not in ('USD','CAD'):raise ValueError('Unsupported source currency')
    return rich,money,currency


def selected_gallery(product,variant):
    variants=product['variants']
    combinations={tuple(v.get('options') or [v.get('option1'),v.get('option2'),v.get('option3')]) for v in variants}
    single=len(combinations)==1
    selected=color_key(variant['title'])
    featured=variant.get('featured_image') or {}
    photo_id=str(featured.get('id',''))
    images=[]
    for media in product.get('media',[]):
        if media.get('media_type') not in (None,'image'):continue
        alt=re.sub(r'^color\s*:\s*','',media.get('alt') or '',flags=re.I)
        bound=single or color_key(alt)==selected or (photo_id and str(media.get('id'))==photo_id)
        if not bound:continue
        src=(media.get('preview_image') or {}).get('src') or media.get('src')
        if src:images.append('https:'+src if src.startswith('//') else src)
    if not images and featured.get('src'):
        src=featured['src'];images=['https:'+src if src.startswith('//') else src]
    return gallery([u for u in images if u.startswith('https://')])


def extract_offers(store,source,seed,source_departments):
    product,money,currency=product_state(source,seed['id'])
    rows=[];seen=set()
    for variant in product['variants']:
        if len(seen)>=4:break
        options=variant.get('options') or [variant.get('option1'),variant.get('option2'),variant.get('option3')]
        key=tuple(options)
        if key in seen:continue
        seen.add(key)
        price=money.get(str(variant['id']))
        if not price or price['currencyCode']!=currency:continue
        images=selected_gallery(product,variant)
        if not images:continue
        amount=float(price['amount'])
        if not amount>0:continue
        title=text(product.get('title') or seed['title'])
        if not re.search(r'\bsunglasses\b',title,re.I):title+=' Sunglasses'
        color=variant['title'] if variant['title']!='Default Title' else None
        row=dict(store=store,title=title,sourceTitle=seed['title'],price=amount,currency=currency,country='US' if currency=='USD' else 'CA',
                 url=BASES[store]+'/products/'+product['handle']+'?variant='+str(variant['id']),images=images,
                 color=color,description=text(product.get('description') or seed.get('body_html')),productType='Sunglasses',accessoryType='sunglasses',
                 sourceDepartments=list(source_departments),sharedDepartmentOffer=len(source_departments)>1,
                 sourceVariantId=str(variant['id']),sourceSKU=variant.get('sku'),tags=[],source='direct-selected-product-state')
        for department in source_departments:rows.append({**row,'department':department})
    return rows


def seeds():
    output=[]
    for store,files in FILES.items():
        products={};memberships=collections.defaultdict(set)
        for file in files:
            for p in read('probes/'+file+'.txt')['products']:
                if not eligible(store,p):continue
                products[p['id']]=p
                if store=='quay':memberships[p['id']].add('men' if '-men-' in file else 'women')
        counts=collections.Counter()
        for product in products.values():
            deps=departments(store,product,memberships[product['id']])
            if not deps or all(counts[d]>=120 for d in deps):continue
            for d in deps:counts[d]+=1
            output.append((store,product,deps))
    return output


def stage():
    pages=ROOT/'product-pages';pages.mkdir(exist_ok=True)
    targets=seeds();save('collection-targets.json',[{'store':s,'id':p['id'],'handle':p['handle'],'departments':d} for s,p,d in targets])
    records=[];failures=[];limited=set();guard=threading.Lock()
    def fetch(target):
        store,seed,deps=target
        with guard:
            if store in limited:return []
        url=BASES[store]+'/products/'+seed['handle'];file=pages/(hashlib.sha256(url.encode()).hexdigest()[:24]+'.html')
        try:
            if file.exists():source=file.read_text()
            else:
                response=requests.get(url,timeout=(8,25),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.8'})
                if response.status_code in (401,403,429):
                    with guard:limited.add(store)
                    raise PermissionError('Access limit HTTP '+str(response.status_code))
                response.raise_for_status();response.encoding='utf-8';source=response.text;file.write_text(source)
            return extract_offers(store,source,seed,deps)
        except Exception as error:
            with guard:failures.append({'store':store,'url':url,'error':str(error)[:160]})
            return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for offset in range(0,len(targets),12):
            for rows in pool.map(fetch,targets[offset:offset+12]):records.extend(rows)
            save('source-records.json',records);save('collection-failures.json',failures)
            print(json.dumps({'productPages':min(offset+12,len(targets)),'targets':len(targets),'departmentOffers':len(records)}),flush=True)
    candidates={}
    for row in records:
        item=normalize(row['store'],row,row['country'])
        if not item:continue
        item['catalog'].update(accessoryType='sunglasses',sourceDepartments=row['sourceDepartments'],sourceVariantId=row['sourceVariantId'],sourceSKU=row['sourceSKU'],sourceTitle=row['sourceTitle'])
        candidates[item['id']]=item
    save('candidates.json',list(candidates.values()))
    checks=read('photo-checks.json') if (ROOT/'photo-checks.json').exists() else {}
    pending=sorted({p['image'] for p in candidates.values()}-checks.keys())
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for i,(url,result) in enumerate(pool.map(check,pending)):
            checks[url]=result
            if i%40==0:save('photo-checks.json',checks);print(json.dumps({'photosChecked':i+1,'photosToCheck':len(pending)}),flush=True)
    save('photo-checks.json',checks)
    good=[]
    for p in candidates.values():
        quality=checks[p['image']]
        if not usable(quality):continue
        p['catalog']['heroImageQuality']={k:quality[k] for k in ('width','height')};good.append(p)
    good.sort(key=lambda p:(p['brand'],float(p['price']),p['title']))
    prior=read('previous-products.json');existing={p['id']:p for p in prior}
    for p in good:
        if p['id'] in existing:raise ValueError('Expansion unexpectedly overlaps an existing product')
    save('products.json',good+prior)
    save('manifest.json',read('previous-manifest.json'));save('prepared-products.json',prior)
    report={'before':len(prior),'after':len(good)+len(prior),'sourcePages':len(targets),'candidates':len(candidates),'addedDepartmentOffers':len(good),'rejectedPhotos':len(candidates)-len(good),'byBrandDepartment':dict(collections.Counter(p['brand']+':'+p['catalog']['department'] for p in good)),'published':False}
    save('expansion-report.json',report);print(json.dumps(report),flush=True)


if __name__=='__main__':stage()
