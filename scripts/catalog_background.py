#!/usr/bin/env python3
"""Bounded direct public collection. No paid APIs, stock checks or auto-publication.
Run with --detach for the local background worker. Stops a store on access limits.
"""
import argparse, concurrent.futures, datetime, hashlib, html, json, os, re, subprocess, sys, time
from pathlib import Path
from urllib.parse import urljoin,urlsplit,parse_qs
import requests
from decimal import Decimal, InvalidOperation
from catalog_product_sources import Document, walk
from catalog_image_quality import gallery
ROOT=Path('output/catalog-expansion-2026-11-15')
TARGETS={
 'fashionnova':('https://www.fashionnova.com',['/collections/new','/collections/mens-new-arrivals?division=men','/collections/new?page=2','/collections/mens-new-arrivals?division=men&page=2','/collections/new?page=3','/collections/mens-new-arrivals?division=men&page=3']),
 'lulus':('https://www.lulus.com',['/categories/7621_19281/new-arrivals.html']),
 'amiri':('https://amiri.com',['/collections/mens-new-arrivals','/collections/womens-new-arrivals']),
 'balmain':('https://us.balmain.com',['/en-us/collections/men-rtw-view-all','/en-us/collections/women-rtw-view-all']),
 'chromehearts':('https://www.chromehearts.com',['/']),
 'gucci':('https://www.gucci.com',['/us/en/ca/men/ready-to-wear-for-men-c-men-readytowear','/us/en/ca/women/ready-to-wear-for-women-c-women-readytowear']),
 'levis':('https://www.levi.com',['/US/en_US/clothing/men/jeans/c/levi_clothing_men_jeans','/US/en_US/clothing/women/jeans/c/levi_clothing_women_jeans']),
 'mango':('https://shop.mango.com',['/us/en/c/women/new-now_56b5c5e9','/us/en/c/men/new-now_a8e08c39']),
 'nike':('https://www.nike.com',['/w/mens-clothing-6ymx6znik1','/w/womens-clothing-5e1x6z6ymx6','/w/mens-shoes-nik1zy7ok','/w/womens-shoes-5e1x6zy7ok']),
 'nike-footwear':('https://www.nike.com',['/w/mens-shoes-nik1zy7ok','/w/womens-shoes-5e1x6zy7ok']),
 'adidas':('https://www.adidas.com',['/us/men-clothing','/us/women-clothing','/us/men-shoes','/us/women-shoes']),
 'newbalance':('https://www.newbalance.com',['/men/clothing/','/women/clothing/','/men/shoes/','/women/shoes/']),
 'timberland':('https://www.timberland.com',['/en-us/c/men/footwear-10039','/en-us/c/women/footwear-10096']),
 'puma':('https://us.puma.com',['/us/en/men/shoes','/us/en/women/shoes']),
 'rickowens':('https://www.rickowens.eu',['/en/US/men','/en/US/women']),
 'uniqlo':('https://www.uniqlo.com',['/us/en/men/new-arrivals','/us/en/women/new-arrivals']),
}
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def save(p,data):
 p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(data,indent=2));tmp.replace(p)
def clean(v):return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' ',str(v or '')))).strip()
class Limited(Exception):pass
def fetch(session,url):
 r=session.get(url,timeout=(8,22),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.8'})
 if r.status_code in (401,403,429):raise Limited(f'HTTP {r.status_code}')
 r.raise_for_status();return r

def extract_page(source,url,store,department,*,surface='catalog'):
 if surface not in ('catalog','glook_finder'):raise ValueError('Unknown extraction surface')
 doc=Document(source);objects=[]
 for attrs,s in doc.scripts:
  if attrs.get('type')=='application/ld+json':
   try:objects.extend(x for x in walk(json.loads(s)) if isinstance(x,dict) and x.get('@type') in ('Product','ProductGroup'))
   except ValueError:pass
 group=next((x for x in objects if x.get('@type')=='ProductGroup'),None)
 obj=group or next(iter(objects),None)
 if not obj:return None
 candidates=obj.get('hasVariant') or [obj]
 requested=parse_qs(urlsplit(url).query).get('color',[None])[0]
 norm=lambda c:str(c or '').casefold().replace('-',' ')
 p=next((x for x in candidates if x.get('offers') and (not requested or norm(x.get('color'))==norm(requested))),None)
 if not p:return None
 offers=p['offers'];offer=offers[0] if isinstance(offers,list) else offers
 price=offer.get('price');currency=offer.get('priceCurrency')
 if surface=='glook_finder':
  currency=currency.strip().upper() if isinstance(currency,str) else None
  supported=json.loads((Path(__file__).parent/'finder_currency_codes.json').read_text())
  if currency not in supported:return None
  try:
   amount=Decimal(str(price))
   if not amount.is_finite() or amount<0:return None
  except (InvalidOperation,TypeError,ValueError):return None
 elif price is None or currency not in ('USD','CAD'):return None
 color=p.get('color');name=clean(obj.get('name') or p.get('name'))
 images=p.get('image') or obj.get('image') or []
 if isinstance(images,(str,dict)):images=[images]
 images=[x.get('url','') if isinstance(x,dict) else x for x in images]
 # Fashion Nova's original selected-color gallery, never unrelated recommendations.
 if store=='fashionnova':
  selected=[]
  for tag in re.findall(r'<img\b[^>]+>',source,re.I):
   attrs=dict(re.findall(r'([\w-]+)=["\']([^"\']*)["\']',tag));alt=html.unescape(attrs.get('alt','')).lower()
   src=html.unescape(attrs.get('src',''))
   if name.lower() in alt and (not color or str(color).lower() in alt) and src.startswith('https://cdn.shopify.com/'):
    selected.append(src)
  if selected:images=selected
 if store=='river-island':
  selected_id=next((m[1] for i in images for m in [re.search(r'(\d{6,})_(?:main|rollover|back|alt\d+)',i)] if m),None)
  if selected_id:
   large=list(dict.fromkeys(re.findall(r'https://images\.riverisland\.com/image/upload/t_ProductImagePortraitLarge/[^\s<>"\\]+',source)))
   large=[i for i in large if '/'+selected_id+'_' in i]
   if large:images=sorted(large,key=lambda i:0 if i.endswith('_main') else 1 if i.endswith('_rollover') else 2)
 images=gallery([urljoin(url,i) for i in images if isinstance(i,str) and i])
 if not images:return None
 return dict(id=str(obj.get('productGroupID') or p.get('sku') or hashlib.sha256(url.encode()).hexdigest()[:16]),title=name,
  url=url,store=store,country=('US' if currency=='USD' else 'CA') if surface=='catalog' else None,department=department,
  price=price,currency=currency,images=images,description=clean(obj.get('description') or p.get('description')),
  color=color,collectedAt=now(),source='direct-jsonld')

def run(store,limit):
 base,paths=TARGETS[store];folder=ROOT/store;session=requests.Session();records=json.loads((folder/'products.json').read_text()) if (folder/'products.json').exists() else [];seen={p['url'] for p in records};errors=[];started=now();requests_count=0
 def status(state):
  save(folder/'products.json',records);save(folder/'status.json',dict(store=store,state=state,startedAt=started,updatedAt=now(),products=len(records),requests=requests_count,errors=errors[-12:],paidSpendUSD=0,published=False))
 status('running')
 try:
  for path in paths:
   if len(records)>=limit:break
   department='women' if re.search(r'women|womens|/w/womens',path) else 'men' if re.search(r'\bmen\b|mens|/w/mens',path) else 'women' if store in ('lulus',) else None
   if store=='fashionnova':department='men' if 'mens' in path else 'women'
   listing_url=base+path;response=fetch(session,listing_url);requests_count+=1
   save(folder/('listing-'+hashlib.sha256(path.encode()).hexdigest()[:8]+'.json'),dict(url=response.url,status=response.status_code,bytes=len(response.content)))
   links=[]
   for href in re.findall(r'href=["\']([^"\']+)',response.text):
    u=urljoin(response.url,html.unescape(href));part=urlsplit(u)
    if part.hostname!=urlsplit(base).hostname:continue
    if re.search(r'/products?/|/p/|/pd/|/t/|/shop/[^?]+\.html|/[^/]+\.html',part.path) and not re.search(r'/categories/|privacy|terms|contact|size-guide',part.path):
     if u not in seen:seen.add(u);links.append(u)
   per_path=100 if store=='fashionnova' else 12
   for url in links[:per_path]:
    if len(records)>=limit:break
    try:
     response=fetch(session,url);requests_count+=1;p=extract_page(response.text,response.url,store,department)
     if p:records.append(p)
    except Limited:raise
    except Exception as exc:errors.append(dict(url=url,error=str(exc)[:180]))
    status('running');time.sleep(.5)
   if len(records)>=limit:break
  if store=='fashionnova':
   for index,old in enumerate(records):
    requested=parse_qs(urlsplit(old['url']).query).get('color',[None])[0]
    if requested and str(requested).casefold().replace('-',' ')!=str(old.get('color','')).casefold().replace('-',' '):
     try:
      response=fetch(session,old['url']);requests_count+=1
      corrected=extract_page(response.text,response.url,store,old.get('department'))
      if corrected:records[index]=corrected
     except Limited:raise
     except Exception as exc:errors.append(dict(url=old['url'],error=str(exc)[:150]))
     status('matching-selected-colors');time.sleep(.5)
  status('completed' if records else 'no-verified-products')
 except Limited as exc:errors.append(dict(error=str(exc)));status('access-limited')
 except Exception as exc:errors.append(dict(error=str(exc)[:200]));status('failed')
 return store

def main():
 ROOT.mkdir(exist_ok=True,parents=True)
 selected = sys.argv[sys.argv.index('--stores')+1].split(',') if '--stores' in sys.argv else list(TARGETS)
 if '--detach' in sys.argv:
  log=open(ROOT/'worker.log','ab',buffering=0)
  proc=subprocess.Popen([sys.executable,__file__]+(['--stores',','.join(selected)] if '--stores' in sys.argv else []),stdout=log,stderr=log,start_new_session=True,cwd=Path.cwd())
  save(ROOT/'job.json',dict(pid=proc.pid,startedAt=now(),state='started',stores=selected,fashionNovaTarget=200,otherStoreProbeLimit=24,paidSpendUSD=0,automaticPublication=False))
  print(json.dumps({'pid':proc.pid,'status':str(ROOT/'job.json')}));return
 # Collection and status are separate from the published catalog.
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
  jobs={pool.submit(run,s,200 if s=='fashionnova' else 24):s for s in selected}
  for job in concurrent.futures.as_completed(jobs):print(json.dumps({'completed':job.result(),'at':now()}),flush=True)
 save(ROOT/'complete.json',dict(finishedAt=now(),paidSpendUSD=0,stores=selected,published=False))
if __name__=='__main__':main()
