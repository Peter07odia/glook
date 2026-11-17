#!/usr/bin/env python3
"""Stage ten new brands from official public product state. Never publishes.

Every selected offer needs its own schema price/currency and variant URL.
Department comes from source tags or explicit adult collection membership.
No budget, size/stock gate, paid API, access-limit retries or retailer JS execution.
"""
import collections
import concurrent.futures
import hashlib
import json
import re
import sys
import threading
from pathlib import Path
from urllib.parse import urlsplit,parse_qs,urljoin

import requests
from catalog_image_quality import gallery
from catalog_product_sources import Document,walk
from catalog_release import normalize,text,category
from repair_catalog_images import check,usable

ROOT=Path('output/brand-expansion-2026-11-15')
BASES={'skims':'https://skims.com/en-ca','princesspolly':'https://us.princesspolly.com','whitefox':'https://whitefoxboutique.com','represent':'https://representclo.com','fearofgod':'https://fearofgod.com/en-ca','cultgaia':'https://cultgaia.com','selfportrait':'https://us.self-portrait.com','alexanderwang':'https://www.alexanderwang.com','kith':'https://kith.com','jaded':'https://jadedldn.com'}
FEEDS={'princesspolly':[('princesspolly','women')],'whitefox':[('whitefox','women')],'represent':[('represent',None)],'fearofgod':[('fearofgod-men-all','men'),('fearofgod-women-all','women')],'cultgaia':[('cultgaia','women')],'selfportrait':[('selfportrait','women')],'alexanderwang':[('alexanderwang',None)],'kith':[('kith-men','men'),('kith-women','women')],'jaded':[('jaded',None)]}
ADULT_EXCLUSIONS=re.compile(r'\b(?:kids?|children|babies|baby|boys?|girls?|youth|junior|toddlers?|infant)\b',re.I)
NON_FASHION=re.compile(r'placeholder|drawing|lifestyle|gift card|perfume|fragrance|oven mitt|apron|cookie jar',re.I)


def read(name):return json.loads((ROOT/name).read_text())
def save(name,value):(ROOT/name).write_text(json.dumps(value,indent=2))


def router_table(source):
    """Decode the published initial React Router reference table as inert JSON."""
    marker='window.__reactRouterContext.streamController.enqueue('
    script=next(c for _,c in Document(source).scripts if c.startswith(marker+'"['))
    raw=json.loads(json.JSONDecoder().raw_decode(script[len(marker):])[0]);cache={}
    def resolve(i,busy=()):
        if i<0:return None
        if i in cache:return cache[i]
        if i in busy:return None
        value=raw[i]
        if isinstance(value,dict):
            value={resolve(int(k[1:]),busy+(i,)) if k.startswith('_') and k[1:].isdigit() else k:resolve(v,busy+(i,)) for k,v in value.items()}
        elif isinstance(value,list):value=[resolve(v,busy+(i,)) if isinstance(v,int) else v for v in value]
        cache[i]=value;return value
    def keys(value):
        return {raw[int(k[1:])] if k.startswith('_') and k[1:].isdigit() else k:v for k,v in value.items()}
    return raw,resolve,keys


def skims_product(source,handle):
    raw,resolve,keys=router_table(source)
    matches=[]
    for i,value in enumerate(raw):
        if not isinstance(value,dict):continue
        mapped=keys(value)
        if 'handle' in mapped and raw[mapped['handle']]==handle and 'description' in mapped and 'media' in mapped and 'variants' in mapped:matches.append(resolve(i))
    if len(matches)!=1:raise ValueError('Missing unique SKIMS main product')
    return matches[0]


def skims_seeds(source,department):
    raw,resolve,keys=router_table(source)
    routes=[keys(v) for v in raw if isinstance(v,dict) and 'collection' in keys(v) and 'products' in keys(v)]
    if len(routes)!=1:raise ValueError('Missing unique SKIMS collection products')
    result={}
    for value in walk(resolve(routes[0]['products'])):
        if not isinstance(value,dict) or not value.get('handle') or not value.get('title') or not value.get('media'):continue
        title=value['title'];ptype=value.get('productType') or value.get('type') or ''
        if ADULT_EXCLUSIONS.search(title+' '+ptype):continue
        if not category({'title':title,'productType':ptype}):continue
        # Collection membership establishes gender, except explicitly shared styles.
        tags=value.get('tags',[]);deps=departments('skims',{'tags':tags},department)
        result[value['handle']]={'id':str(value.get('id','')).split('/')[-1],'handle':value['handle'],'title':title,'product_type':ptype,'tags':tags,'departments':deps}
    return list(result.values())[:65]


def departments(store,p,membership=None):
    tags={str(t).lower() for t in p.get('tags',[])};deps=set()
    if tags.intersection({'unisex','gender:unisex','sizetext:unisex'}):deps.update(('men','women'))
    if tags.intersection({'men','mens',"men's",'gender:mens','gender:male'}):deps.add('men')
    if tags.intersection({'women','womens',"women's",'gender:womens','gender:female'}):deps.add('women')
    if membership:deps.add(membership)
    return sorted(deps)


def allowed_vendor(store,product):
    vendor=product.get('vendor','').casefold()
    if store=='princesspolly':return vendor=='princess polly'
    if store=='kith':return vendor in {'kith','kith treats','kith women','kith women active'}
    return True


def schema_offers(source,handle):
    """Only exact selected-product offers; ignore recommendations and currencies elsewhere."""
    result={}
    for attrs,script in Document(source).scripts:
        if attrs.get('type')!='application/ld+json':continue
        try:data=json.loads(script)
        except ValueError:continue
        for obj in walk(data):
            if not isinstance(obj,dict) or obj.get('@type') not in ('Product','ProductGroup'):continue
            offers=obj.get('offers') or []
            if isinstance(offers,dict):offers=[offers]
            for offer in offers:
                if not isinstance(offer,dict):continue
                u=offer.get('url') or offer.get('@id') or obj.get('url') or ''
                if '/products/'+handle != urlsplit(u).path.removeprefix('/en-ca').removeprefix('/en-us'):continue
                variant=parse_qs(urlsplit(u).query).get('variant',[None])[0]
                currency=offer.get('priceCurrency')
                try:price=float(offer.get('price'))
                except (ValueError,TypeError):continue
                if variant and currency in ('USD','CAD') and price>0:
                    fact={'price':price,'currency':currency,'sourceOfferURL':u}
                    if variant in result and result[variant]!=fact:raise ValueError('Contradictory selected-variant schema prices')
                    result[variant]=fact
    if not result:raise ValueError('No exact selected-variant schema prices with supported currency')
    return result


def extract_shopify(store,source,seed,deps,page_url):
    offers=schema_offers(source,seed['handle']);variants=seed['variants'];options=seed.get('options',[])
    color_position=next((o['position'] for o in options if o['name'].lower() in ('color','colour')),None)
    colors={v.get('option'+str(color_position)) for v in variants} if color_position else {None}
    rows=[];seen=set()
    for variant in variants:
        color=variant.get('option'+str(color_position)) if color_position else None
        if color in seen:continue
        fact=offers.get(str(variant['id']))
        if not fact:continue
        seen.add(color)
        if len(seen)>3:break
        selected_ids={v['id'] for v in variants if not color_position or v.get('option'+str(color_position))==color}
        images=[]
        for media in seed.get('images',[]):
            bound=len(colors)==1 or bool(set(media.get('variant_ids',[]))&selected_ids) or (color and text(media.get('alt')).casefold()==color.casefold())
            if bound and media.get('src'):images.append(media['src'])
        images=gallery(images)
        if not images:continue
        ptype=seed.get('product_type','')
        if ptype=='Crewnecks':ptype='Sweatshirts'
        row=dict(store=store,title=seed['title'],sourceTitle=seed['title'],description=text(seed.get('body_html')),productType=ptype,
                 price=fact['price'],currency=fact['currency'],country='CA' if fact['currency']=='CAD' else 'US',
                 url=page_url.split('?')[0]+'?variant='+str(variant['id']),images=images,color=color,
                 sourceVariantId=str(variant['id']),sourceSKU=variant.get('sku'),sourceVendor=seed.get('vendor'),
                 sourceOfferURL=fact['sourceOfferURL'],sourceDepartments=deps,sharedDepartmentOffer=len(deps)>1,tags=[],source='official-public-feed-and-exact-variant-schema')
        if not category(row):continue
        for dept in deps:rows.append({**row,'department':dept})
    return rows


def extract_skims(source,seed,page_url):
    product=skims_product(source,seed['handle']);offers=schema_offers(source,seed['handle'])
    variants=product['variants']['nodes'];selected=variants[0];ident=selected['id'].split('/')[-1];fact=offers.get(ident)
    if not fact:raise ValueError('Missing SKIMS selected variant schema offer')
    price=selected['price']
    if price['currencyCode']!=fact['currency'] or float(price['amount'])!=fact['price']:raise ValueError('SKIMS product money differs from schema')
    options=selected.get('selectedOptions',[]);color=next((o['value'] for o in options if o['name'].lower()=='color'),None)
    colors={o['value'] for v in variants for o in v.get('selectedOptions',[]) if o['name'].lower()=='color'}
    if len(colors)>1:raise ValueError('SKIMS handle unexpectedly combines colors')
    images=gallery([m['image']['url'] for m in product['media']['nodes'] if m.get('mediaContentType')=='IMAGE' and m.get('image',{}).get('url')])
    row=dict(store='skims',title=product['title'],sourceTitle=product['title'],description=text(product.get('description')),productType=product.get('productType'),
             price=fact['price'],currency=fact['currency'],country='CA' if fact['currency']=='CAD' else 'US',
             url=page_url.split('?')[0]+'?variant='+ident,images=images,color=color,sourceVariantId=ident,sourceSKU=selected.get('sku'),
             sourceOfferURL=fact['sourceOfferURL'],sourceVendor=product.get('vendor'),sourceDepartments=seed['departments'],sharedDepartmentOffer=len(seed['departments'])>1,tags=[],source='official-selected-product-state-and-schema')
    return [{**row,'department':dept} for dept in seed['departments']] if images and category(row) else []


def targets():
    rows=[]
    for store,files in FEEDS.items():
        seen={};memberships=collections.defaultdict(set)
        for name,dept in files:
            for p in read('probes/'+name+'.txt')['products']:
                if not allowed_vendor(store,p):continue
                identity=p['title']+' '+p.get('product_type','')
                if ADULT_EXCLUSIONS.search(identity) or NON_FASHION.search(identity):continue
                ptype='Sweatshirts' if p.get('product_type')=='Crewnecks' else p.get('product_type')
                if not category({'title':p['title'],'productType':ptype}):continue
                deps=departments(store,p,dept)
                if not deps:continue
                seen[p['id']]=p;memberships[p['id']].update(deps)
        counts=collections.Counter()
        for ident,p in seen.items():
            deps=sorted(memberships[ident])
            if all(counts[d]>=60 for d in deps):continue
            for d in deps:counts[d]+=1
            rows.append((store,p,deps))
    for name,dept in [('skims-women','women'),('skims-men','men')]:
        for seed in skims_seeds((ROOT/'probes'/(name+'.txt')).read_text(),dept):rows.append(('skims',seed,seed['departments']))
    return rows


def stage(cached_only=False):
    pages=ROOT/'product-pages';pages.mkdir(exist_ok=True)
    targets_list=targets();save('collection-targets.json',[{'store':s,'handle':p['handle'],'departments':d} for s,p,d in targets_list])
    # Reuse initial successful evidence pages; do not repeat those requests.
    for store in FEEDS:
        probe=ROOT/'probes'/(store+'-page.txt')
        if not probe.exists():continue
        first=read('probes/'+store+'.txt')['products'][0] if (ROOT/'probes'/(store+'.txt')).exists() else None
        if first:
            source=probe.read_text()
            if '/products/'+first['handle'] not in source:continue
            url=BASES[store]+'/products/'+first['handle'];(pages/(hashlib.sha256(url.encode()).hexdigest()[:24]+'.html')).write_text(source)
    for name,handle in [('skims-women-page','cotton-fleece-logo-straight-leg-pant-merlot'),('skims-men-page','jersey-lounge-mens-relaxed-straight-leg-pant-dark-roast')]:
        url=BASES['skims']+'/products/'+handle;(pages/(hashlib.sha256(url.encode()).hexdigest()[:24]+'.html')).write_text((ROOT/'probes'/(name+'.txt')).read_text())
    records=[];failures=[]
    prior_failures=read('collection-failures.json') if (ROOT/'collection-failures.json').exists() else []
    limited={f['store'] for f in prior_failures if 'Access limit HTTP' in f.get('error','')}
    guard=threading.Lock();hosts={s:threading.Semaphore(2) for s in BASES}
    def fetch(target):
        store,seed,deps=target
        url=BASES[store]+'/products/'+seed['handle'];file=pages/(hashlib.sha256(url.encode()).hexdigest()[:24]+'.html')
        try:
            with hosts[store]:
                if file.exists():source=file.read_text()
                else:
                    if cached_only:return []
                    with guard:
                        if store in limited:return []
                    response=requests.get(url,timeout=(8,30),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.8'})
                    if response.status_code in (401,403,429) or '/risk/action/limit' in response.url:
                        with guard:limited.add(store)
                        raise PermissionError('Access limit HTTP '+str(response.status_code))
                    response.raise_for_status()
                    if '/products/'+seed['handle'] not in urlsplit(response.url).path:raise ValueError('Product redirected away from its exact page')
                    response.encoding='utf-8';source=response.text;file.write_text(source)
                return extract_skims(source,seed,url) if store=='skims' else extract_shopify(store,source,seed,deps,url)
        except Exception as error:
            with guard:failures.append({'store':store,'url':url,'error':str(error)[:180]})
            return []
    # Interleave hosts so one retailer is never flooded with the entire queue.
    groups=collections.defaultdict(list)
    for t in targets_list:groups[t[0]].append(t)
    ordered=[]
    while any(groups.values()):
        for g in groups.values():
            if g:ordered.append(g.pop(0))
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for offset in range(0,len(ordered),24):
            for result in pool.map(fetch,ordered[offset:offset+24]):records.extend(result)
            save('source-records.json',records);save('collection-failures.json',prior_failures+failures)
            print(json.dumps({'processed':min(offset+24,len(ordered)),'targets':len(ordered),'offers':len(records),'limited':sorted(limited)}),flush=True)
    candidates={}
    for row in records:
        p=normalize(row['store'],row,row['country'])
        if not p:continue
        p['catalog'].update({k:row.get(k) for k in ('sourceVariantId','sourceSKU','sourceVendor','sourceTitle','sourceDepartments','sourceOfferURL')});candidates[p['id']]=p
    save('candidates.json',list(candidates.values()))
    checks=read('photo-checks.json') if (ROOT/'photo-checks.json').exists() else {}
    pending=sorted({p['image'] for p in candidates.values()}-checks.keys())
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for i,(url,result) in enumerate(pool.map(check,pending)):
            checks[url]=result
            if i%40==0:save('photo-checks.json',checks);print(json.dumps({'photosChecked':i+1,'photosToCheck':len(pending)}),flush=True)
    save('photo-checks.json',checks);good=[]
    for p in candidates.values():
        quality=checks[p['image']]
        if not usable(quality):continue
        p['catalog']['heroImageQuality']={k:quality[k] for k in ('width','height')};good.append(p)
    good.sort(key=lambda p:(p['brand'],float(p['price']),p['title']))
    brands={p['catalog']['retailer'] for p in good}
    if brands!=set(BASES):raise ValueError('Incomplete ten-brand expansion: '+str(set(BASES)-brands))
    prior=read('previous-products.json');old={p['id'] for p in prior}
    if old.intersection(p['id'] for p in good):raise ValueError('Unexpected prior overlap')
    save('products.json',good+prior);save('manifest.json',read('previous-manifest.json'));save('prepared-products.json',prior)
    report={'before':len(prior),'after':len(prior)+len(good),'addedOffers':len(good),'newBrands':len(brands),'byBrandDepartment':dict(collections.Counter(p['brand']+':'+p['catalog']['department'] for p in good)),'targetPages':len(targets_list),'cachedPages':len(list(pages.glob('*.html'))),'limitedStores':sorted(limited),'failureRecords':len(prior_failures)+len(failures),'rejectedPhotos':len(candidates)-len(good),'paidSpendUSD':0,'published':False}
    save('expansion-report.json',report);print(json.dumps(report),flush=True)


if __name__=='__main__':stage(cached_only='--cached-only' in sys.argv)
