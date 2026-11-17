#!/usr/bin/env python3
"""Bounded, source-backed men's streetwear expansion. Stages; never publishes.

Uses saved official collection probes and verified CAD stockist feeds. No paid
APIs, stock/size requests, access-limit retries, invented prices or trend tags.
"""
import collections
import concurrent.futures
import hashlib
import html
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

import requests

from catalog_background import clean
from catalog_image_quality import gallery, product_photo_url
from catalog_product_sources import extract
from catalog_release import normalize
from expand_style_catalog import shopify_product
from repair_catalog_images import check, usable

ROOT = Path('output/mens-style-expansion-2026-11-15')
PROBES = ROOT / 'probes'
BRANDS = {'nike':'Nike', 'jordan':'Jordan', 'adidas':'Adidas', 'newbalance':'New Balance', 'puma':'Puma', 'asics':'ASICS', 'converse':'Converse', 'vans':'Vans', 'reebok':'Reebok', 'saucony':'Saucony', 'clarks':'Clarks', 'clarksoriginals':'Clarks'}
STOCKISTS = {'sizeca':('https://size.ca','size? Canada'), 'nrml':('https://nrml.ca','NRML'), 'solestop':('https://www.solestop.com','Solestop'), 'livestock':('https://www.deadstock.ca','Livestock')}
NOT_MENS = re.compile(r"\b(?:womens?|women['’]s|wmns|girls?|boys?|kids?|children|toddlers?|infants?|junior|youth|big kids|little kids|grade school)\b|\(gs\)", re.I)
PERFORMANCE = re.compile(r'\b(?:cleats?|golf|spikes?|football boots?|basketball shoes|road running shoes|trail running shoes)\b',re.I)
RESEARCH_STYLES = re.compile(r'air force|dunk|air max|p-?6000|vomero|cortez|field general|air jordan 1|samba|gazelle|spezial|campus|superstar|stan smith|speedcat|palermo|suede|easy rider|530|574|2002|1906|9060|740|204l|gel[- ]?(?:1130|nyc)|gt[- ]?2160|chuck|all star|old skool|authentic|sk8|club c|classic leather|shadow|jazz',re.I)
STYLE_ORDER = {'Nike':['air force','dunk','air max','p-?6000','vomero','cortez','field general'], 'Adidas':['samba','gazelle','spezial','campus','superstar','stan smith'], 'New Balance':['530','9060','2002','1906','574','740','204l'], 'Puma':['speedcat','palermo','suede','easy rider'], 'ASICS':['gel[- ]?1130','gel[- ]?nyc','gt[- ]?2160'], 'Converse':['chuck 70','chuck','all star'], 'Vans':['old skool','authentic','sk8'], 'Reebok':['club c','classic leather'], 'Jordan':['air jordan 1','jordan 1']}


def style_rank(product):
    patterns=STYLE_ORDER.get(product['brand'],[])
    return next((i for i,pattern in enumerate(patterns) if re.search(pattern,product['title'],re.I)),len(patterns)+1)


def mens_shoe_type(title, product_type='', description='', brand=''):
    # "Pump" is also a Reebok sneaker technology, and "flat" often describes
    # a sole. Those words alone must not turn men's sneakers into women's pumps.
    for identity in (title+' '+product_type, description):
        for kind,pattern in (('boot',r'\bboots?\b'),('loafer',r'\bloafers?\b'),('sandal',r'\b(?:sandals?|slides?|flip[- ]flops?)\b'),('slipper',r'\bslippers?\b'),('clog',r'\b(?:clogs?|mules?)\b'),('moccasin',r'\bmoccasins?\b')):
            if re.search(pattern,identity,re.I):return kind
    return None if brand=='Clarks' else 'sneaker'


def read(name): return json.loads((ROOT / name).read_text())
def save(name, value): (ROOT / name).write_text(json.dumps(value, indent=2))
def brand_key(value): return re.sub(r'[^a-z0-9]', '', value.lower())


def next_data(source):
    match = re.search(r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', source, re.S)
    if not match: raise ValueError('Missing public product state')
    return json.loads(match[1])['props']


def nike_product(source, url, expected_code, trend_sources=()):
    data = next_data(source)['pageProps']
    product = data['selectedProduct']
    if product['styleColor'] != expected_code or data['styleColor'] != expected_code:
        raise ValueError('Selected Nike colorway differs from the shopping URL')
    if not set(product.get('genders', [])).intersection(('MEN', 'UNISEX')):
        return None
    if product.get('isNBY') or product.get('isJerseyID'): return None
    info, price = product['productInfo'], product['prices']
    title = info['fullTitle']
    if NOT_MENS.search(title): return None
    images = []
    for card in product.get('contentImages', []):
        if card['cardType'] != 'image': continue
        image = card.get('properties', {}).get('squarish', {}).get('url')
        if image: images.append(image.replace('/t_default/', '/t_PDP_1728_v1/'))
    brand = 'Jordan' if any('jordan' in b.lower() for b in product.get('brands',[])) else 'Nike'
    return dict(title=title, brand=brand, url=url, department='men', country='US', currency=price['currency'], price=price['currentPrice'],
                images=gallery(images), color=product.get('colorDescription'), description=clean(info.get('productDescription')),
                productType=product.get('productType'), footwearType=mens_shoe_type(title,description=clean(info.get('productDescription')),brand=brand) if product.get('productType')=='FOOTWEAR' else None,
                styleCode=expected_code, tags=['Retailer best sellers'] if trend_sources else [], trendSources=list(trend_sources),
                sourceCollection=next(iter(trend_sources), None), source='direct-selected-product-state')


def stockist_code(product):
    for tag in product.get('tags', []):
        if tag.startswith('Vendor Style_'): return tag.split('_', 1)[1].upper().strip()
    option = next((o for o in product.get('options', []) if o['name'].lower() in ('style','style code')), None)
    if option and len(option.get('values', [])) == 1: return option['values'][0].upper()
    text = product['handle']+' '+product['title']
    patterns = {'nike':r'\b[A-Z]{1,3}\d{4,6}-\d{3}\b', 'jordan':r'\b[A-Z]{1,3}\d{4,6}-\d{3}\b', 'adidas':r'\b[A-Z]{2}\d{4}\b',
                'newbalance':r'\b[UM]?(?:9060|1906|2002|530|574|740|204L)[A-Z0-9]+\b', 'puma':r'\b\d{6}[-_]\d{2}\b', 'asics':r'\b\d{4}[A-Z]\d{3}[.-]\d{3}\b', 'converse':r'\b[A-Z]\d{5,6}C(?:-\d{3})?\b'}
    match = re.search(patterns.get(brand_key(product['vendor']), r'(?!)'), text, re.I)
    return match[0].upper() if match else None


def stockist_product(product, store):
    brand = BRANDS.get(brand_key(product['vendor']))
    if not brand or NOT_MENS.search(product['title']+' '+product['product_type']): return None
    if any(re.match(r'gender[ _]designation[:_]\s*women',tag,re.I) for tag in product.get('tags',[])): return None
    if re.search(r'\b(?:gs|ps|td)\b', product['title'], re.I): return None
    if PERFORMANCE.search(product['title']): return None
    row = shopify_product(product, store, STOCKISTS[store][0], hint='sneaker', department='men')
    if not row: return None
    row.update(country='CA', currency='CAD', brand=brand, styleCode=stockist_code(product),
               sourceCollection=STOCKISTS[store][0]+'/collections/mens-footwear',
               description=clean(product.get('body_html'))+'\n\nRetailer: '+STOCKISTS[store][1]+'.')
    row['footwearType']=mens_shoe_type(product['title'],product['product_type'],clean(product.get('body_html')),brand)
    # Known mismatched retailer assets must not turn an AF1 into a P-6000.
    if brand in ('Nike','Jordan') and row['styleCode']:
        selected = row['styleCode'].replace('_','-')
        photos = []
        for image in row['images']:
            codes = {m.upper().replace('_','-') for m in re.findall(r'(?<![A-Z0-9])[A-Z]{1,3}\d{4,6}[-_]\d{3}(?![A-Z0-9])', image, re.I)}
            if not codes or selected in codes: photos.append(image)
        if not photos: return None
        row['images'] = photos
    row['images'] = gallery(row['images'])
    return row


def puma_products(source):
    props = next_data(source)
    if str(props.get('country','')).lower() != 'us': raise ValueError('Wrong Puma market')
    data = next(json.loads(v['data'])['searchProducts'] for v in props['urqlState'].values() if '"searchProducts"' in v.get('data',''))
    links = [html.unescape(x) for x in re.findall(r'href="([^"<>]+/pd/[^"<>]+)"', source)]
    rows = []
    collection = 'https://us.puma.com/us/en/men/best-sellers'
    for item in data['itemsSection']['items']:
        hit = item['productSearchHit']; master, variant = hit['masterProduct'], hit['variantProduct']
        title = master['name']
        if NOT_MENS.search(title) or PERFORMANCE.search(title): continue
        link = next((link for link in links if '/'+master['id']+'?' in link and parse_qs(urlsplit(link).query).get('swatch') == [hit['color']]), None)
        if not link: continue
        images = gallery([i['href'] for i in variant.get('images', []) if i.get('href')])
        if not images: continue
        amount = variant['productPrice']['salePrice'] or variant['productPrice']['price']
        if not amount > 0: continue
        rows.append(dict(title=html.unescape(title), url=urljoin('https://us.puma.com',link), brand='Puma', department='men', country='US', currency='USD', price=amount,
                         images=images, color=variant['colorName'], productType=variant.get('subHeader'), styleCode=variant['styleNumber'],
                         tags=['Retailer best sellers'], trendSources=[collection], sourceCollection=collection, source='direct-selected-product-state'))
    return rows


def converse_products(source):
    rows = []
    collection = 'https://www.converse.com/shop/mens-best-sellers/f/clothing-and-accessories'
    for card in re.split(r'<div\s+class="product-tile\s', source)[1:]:
        link = re.search(r'<a[^>]*class="product-tile__img-url"[^>]*href="([^"]+)"', card)
        name = re.search(r'product-tile__name">\s*<a[^>]*>(.*?)</a>', card, re.S)
        price = re.search(r'<div class="product-price"[^>]*>(.*?)</div>', card, re.S)
        subtitle = re.search(r'<p class="product-tile__secondary-badge[^>]*>(.*?)</p>',card,re.S)
        if not all((link, name, price, subtitle)): continue
        title = clean(name[1]); identity = clean(subtitle[1])
        if NOT_MENS.search(title+' '+identity) or not re.search(r"men|unisex",identity,re.I): continue
        amounts = set(re.findall(r'\$(\d+(?:\.\d{2})?)',price[1]))
        # A multi-color price range cannot establish this selected color's price.
        if len(amounts) != 1: continue
        url = html.unescape(link[1]); params = parse_qs(urlsplit(url).query)
        color = next((v[0] for k,v in params.items() if k.endswith('_color')),None)
        images = [html.unescape(u).split('?')[0] for u in re.findall(r'(?:data-src|data-srcset)="(https://[^" ]+)"',card.split('product-tile__swatches')[0])]
        if not images: continue
        rows.append(dict(title=title, url=url, brand='Converse', department='men', country='US', currency='USD', price=next(iter(amounts)),
                         images=gallery(images[:1]), color=color, productType=identity, tags=['Retailer best sellers'], trendSources=[collection], sourceCollection=collection,
                         styleCode=(params.get('styleNo') or [''])[0], source='direct-collection-card'))
    return rows


def fetch_pages(targets):
    folder = ROOT/'product-pages'; folder.mkdir(exist_ok=True)
    rows = []; failures = []; limited = set()
    def get(target):
        store, url, meta = target
        if store in limited: return None
        file = folder/(hashlib.sha256(url.encode()).hexdigest()[:24]+'.html')
        try:
            if file.exists(): source=file.read_text()
            else:
                response=requests.get(url,timeout=(8,25),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.8'})
                if response.status_code in (401,403,429): limited.add(store);raise PermissionError('Access limit HTTP '+str(response.status_code))
                response.raise_for_status();response.encoding='utf-8';source=response.text;file.write_text(source)
            if store=='nike': row=nike_product(source,url,meta['code'],meta['trends'])
            else:
                row=extract('gap',source,url);row.update(department='men',tags=['Retailer best sellers'],trendSources=[meta['collection']],sourceCollection=meta['collection'])
            if row: row['store']=store
            return row
        except Exception as error: failures.append({'store':store,'url':url,'error':str(error)[:160]});return None
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for offset in range(0,len(targets),12):
            rows.extend(row for row in pool.map(get,targets[offset:offset+12]) if row)
            save('page-products.json',rows);save('collection-failures.json',failures)
            print(json.dumps({'pagesChecked':min(offset+12,len(targets)),'pageTargets':len(targets),'products':len(rows)}),flush=True)
    return rows


def collect():
    records=[]; nike={}
    for name in ('nike-af1','nike-dunk','nike-airmax','nike-retro','nike-best-shoes','nike-best-clothing'):
        wall=next_data((PROBES/(name+'.html')).read_text())['pageProps']['initialState']['Wall']
        collection=wall['canonicalUrl']
        for group in wall['productGroupings']:
            chosen=group.get('products',[])[:3 if name=='nike-best-clothing' else 6]
            for product in chosen:
                if product['productType'] not in ('FOOTWEAR','APPAREL'):continue
                title=' '.join(product['copy'].values())
                if NOT_MENS.search(title) or PERFORMANCE.search(title):continue
                url=product['pdpUrl']['url'];old=nike.get(url)
                trends=[collection] if 'best-' in name or product.get('badgeAttribute')=='BEST_SELLER' else []
                if product.get('badgeAttribute')=='BEST_SELLER':trends.append(collection)
                nike[url]={'code':product['productCode'],'kind':product['productType'],'collections':list(dict.fromkeys((old or {}).get('collections',[])+[name])), 'trends':list(dict.fromkeys((old or {}).get('trends',[])+trends))}
    # Independent allowances keep a large sneaker collection from consuming
    # every target before the apparel bestsellers reach collection.
    targets=[('nike',url,meta) for url,meta in nike.items() if meta['kind']=='APPAREL'][:100]
    chosen=set()
    for collection,limit in (('nike-af1',60),('nike-dunk',40),('nike-airmax',40),('nike-retro',40)):
        group=[('nike',url,meta) for url,meta in nike.items() if meta['kind']=='FOOTWEAR' and collection in meta['collections'] and url not in chosen][:limit]
        targets.extend(group);chosen.update(url for _,url,_ in group)
    gap_collection='https://www.gap.com/browse/men/mens-best-sellers?cid=3031523'
    for ident in read('probes/gap-bestseller-ids.json')[:50]:
        targets.append(('gap','https://www.gap.com/browse/product.do?pid='+ident,{'collection':gap_collection}))
    if (PROBES/'gap-fleece-targets.json').exists():
        for product in read('probes/gap-fleece-targets.json')[:60]:
            targets.append(('gap','https://www.gap.com/browse/product.do?pid='+product['id'],{'collection':product['collection']}))
    save('page-targets.json',targets)
    records.extend(fetch_pages(targets))
    for name in ('puma-best.html','puma-best-2.txt','puma-best-3.html'):
        for row in puma_products((PROBES/name).read_text()):row['store']='puma';records.append(row)
    for row in converse_products((PROBES/'converse-best-apparel.html').read_text()):row['store']='converse';records.append(row)
    for store in STOCKISTS:
        if read('probes/'+store+'-currency.json').get('currency')!='CAD':raise ValueError('Unverified stockist currency')
        files=[PROBES/(store+'.txt')]
        if (PROBES/(store+'-2.html')).exists():files.append(PROBES/(store+'-2.html'))
        for file in files:
            for product in json.loads(file.read_text())['products']:
                row=stockist_product(product,store)
                if row:row['store']=store;records.append(row)
    save('source-records.json',records)
    return records


def stage():
    records=collect();proposed={}
    for raw in records:
        try:p=normalize(raw['store'],raw,raw.get('country','US'))
        except Exception:continue
        if not p or p['catalog']['department']!='men':continue
        p['brand']=raw.get('brand') or p['brand'];p['catalog']['manufacturerStyleCode']=raw.get('styleCode')
        proposed[p['id']]=p
    # Do not inflate the expansion with identical manufacturer colorways from
    # several stockists. Official offers lead; other duplicates use lower price.
    unique={}
    for p in proposed.values():
        c=p['catalog'];code=c.get('manufacturerStyleCode')
        key=(p['brand'],re.sub(r'[^A-Z0-9]','',code.upper())) if code else (p['brand'],p['title'].casefold(),c.get('currentColor'))
        old=unique.get(key)
        direct=c['retailer'] in ('nike','puma');old_direct=old and old['catalog']['retailer'] in ('nike','puma')
        if not old or (direct and not old_direct) or (direct==bool(old_direct) and c['currency']==old['catalog']['currency'] and float(p['price'])<float(old['price'])):unique[key]=p
    candidates=list(unique.values());save('candidates.json',candidates)
    checks=read('photo-checks.json') if (ROOT/'photo-checks.json').exists() else {}
    pending=sorted({p['image'] for p in candidates}-checks.keys())
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for i,(url,result) in enumerate(pool.map(check,pending)):
            checks[url]=result
            if i%40==0:save('photo-checks.json',checks);print(json.dumps({'photosChecked':i+1,'photosToCheck':len(pending)}),flush=True)
    save('photo-checks.json',checks)
    accepted=[]
    for p in candidates:
        quality=checks[p['image']]
        if not usable(quality):continue
        p['catalog']['heroImageQuality']={k:quality[k] for k in ('width','height')};accepted.append(p)
    prior=read('previous-products.json');merged={p['id']:p for p in prior};conflicts=[]
    previous_offers={(p['catalog']['country'],p['url']):p for p in prior}
    for p in accepted:
        old=merged.get(p['id']) or previous_offers.get((p['catalog']['country'],p['url']))
        if old and old['catalog']['department']!='men':conflicts.append(p['id']);continue
        if old:
            p['id']=old['id']
            p['catalog']={**old['catalog'],**p['catalog']}
        merged[p['id']]=p
    # Put the requested affordable lifestyle styles at the front within each
    # new shoe brand; existing offers remain available for browsing/filtering.
    shoes=[p for p in accepted if p['catalog']['kind']=='footwear' and p['id'] not in conflicts]
    priority=['Nike','Adidas','New Balance','Puma','ASICS','Converse','Vans','Reebok','Jordan','Saucony','Clarks']
    shoes.sort(key=lambda p:(priority.index(p['brand']) if p['brand'] in priority else 99,style_rank(p),float(p['price']),-len(p['enrichedData']['images'])))
    shoe_ids={p['id'] for p in shoes};products=shoes+[p for p in merged.values() if p['id'] not in shoe_ids]
    save('products.json',products)
    save('manifest.json',read('previous-manifest.json'));save('prepared-products.json',prior)
    save('expansion-report.json',{'before':len(prior),'after':len(products),'sourceRecords':len(records),'uniqueCandidates':len(candidates),'accepted':len(accepted),'photoRejections':len(candidates)-len(accepted),'departmentConflictsPreserved':conflicts,'acceptedByBrand':dict(collections.Counter(p['brand'] for p in accepted)),'published':False})
    print(json.dumps(read('expansion-report.json')),flush=True)


if __name__=='__main__':stage()
