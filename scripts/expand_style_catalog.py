#!/usr/bin/env python3
"""Bounded women’s footwear and explicit bestseller membership. No paid APIs or stock checks."""
import collections,concurrent.futures,datetime,hashlib,html,json,re,sys,time
from pathlib import Path
from urllib.parse import urljoin,urlsplit
import requests
from catalog_background import extract_page
from catalog_product_sources import Document,walk
ROOT=Path('output/catalog-expansion-2026-11-15');PROBES=ROOT/'probes'
NOW=datetime.datetime.now(datetime.timezone.utc).isoformat()
SOURCES={
 'stevemadden':('https://www.stevemadden.com',[
  ('stevenmadden-sandals','sandal',None),('stevenmadden-wedges','wedge',None),('stevenmadden-heels','heel',None),
  ('stevenmadden-best',None,'https://www.stevemadden.com/collections/womens-best-sellers-2'),
  ('stevenmadden-clothing-best',None,'https://www.stevemadden.com/collections/clothing-best-sellers')]),
 'dolcevita':('https://www.dolcevita.com',[('dolcevita-sandals','sandal',None),('dolcevita-wedges','wedge',None),('dolcevita-pumps','heel',None)]),
 'ninewest':('https://ninewest.com',[('ninewest-sandals','sandal',None),('ninewest-heels','pump',None),('ninewest-wedges','wedge',None),('ninewest-slippers','flat',None)]),
 'birdies':('https://birdies.com',[('birdies-all',None,None),('birdies-heron','slipper',None)]),
}
def clean(v):return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' ',str(v or '')))).strip()
def save(store,items):
 folder=ROOT/store;folder.mkdir(exist_ok=True);(folder/'products.json').write_text(json.dumps(items,indent=2));return len(items)
def shopify_product(p,store,base,hint=None,trend=None,department='women'):
 if department not in ('men','women'):raise ValueError('An explicit adult department is required')
 if re.search(r'\b(kids?|children|toddlers?|babies|baby|boys?|girls?)\b',p['title']+' '+p['product_type'],re.I):return None
 options=p.get('options',[]);color_opt=next((v['position'] for v in options if v['name'].lower() in ('color','colour')),None)
 variants=p.get('variants',[])
 if not variants:return None
 chosen=variants[0];color=chosen.get('option'+str(color_opt)) if color_opt else None
 colors={v.get('option'+str(color_opt)) for v in variants} if color_opt else set()
 selected={v['id'] for v in variants if not color_opt or v.get('option'+str(color_opt))==color}
 images=[]
 for image in p.get('images',[]):
  ids=set(image.get('variant_ids') or [])
  if len(colors)>1 and not ids.intersection(selected) and not (color and color.casefold() in str(image.get('alt','')).casefold()):continue
  if image.get('src','').startswith('https://'):images.append(image['src'])
 if not images:return None
 price=chosen.get('price')
 try:
  if not 0<float(price)<100000:return None
 except (ValueError,TypeError):return None
 title=p['title'];desc=clean(p.get('body_html'));ptype=p['product_type'];tags=p.get('tags',[])
 shoe='shoe' in ptype.lower() or hint or store in ('ninewest','birdies')
 if shoe:
  identity=' '.join([title,ptype,desc[:900]])
  kinds=[('wedge',r'\bwedges?\b'),('slipper',r'\bslippers?\b'),('pump',r'\bpumps?\b'),('flat',r'\b(flats?|ballet|ballerinas?)\b'),('loafer',r'\bloafers?\b'),('boot',r'\bboots?\b'),('sneaker',r'\b(sneakers?|trainers?)\b'),('sandal',r'\b(sandals?|slides?|flip[- ]flops?)\b'),('heel',r'\bheels?\b')]
  footwear=hint if hint in ('wedge','slipper','pump','flat') else next((k for k,rx in kinds if re.search(rx,identity,re.I)),hint)
  if not footwear:return None
 else:footwear=None
 return dict(id=str(p['id']),title=title,url=base+'/products/'+p['handle'],department=department,country='US',currency='USD',price=price,
  color=color,images=images[:12],description=desc,productType=ptype,footwearType=footwear,tags=tags+(['Retailer best sellers'] if trend else []),
  trendSources=[trend] if trend else [],sourceCollection=trend,collectedAt=NOW,source='direct-public-product-feed')
def read_feeds():
 counts={}
 for store,(base,sources) in SOURCES.items():
  records={}
  for probe,hint,trend in sources:
   for p in json.loads((PROBES/(probe+'.txt')).read_text()).get('products',[]):
    row=shopify_product(p,store,base,hint,trend)
    if row:
     prior=records.get(row['url'])
     if prior and prior.get('trendSources') and not row.get('trendSources'):row['tags']+=['Retailer best sellers'];row['trendSources']=prior['trendSources']
     records[row['url']]=row
  counts[store]=save(store,list(records.values()))
 return counts

def fetch(url):
 r=requests.get(url,timeout=(8,25),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.8'})
 if r.status_code in (401,403,429):raise PermissionError(f'Access limit HTTP {r.status_code}')
 r.raise_for_status();r.encoding='utf-8';return r.text

def bestsellers():
 targets=[]
 # Only main-list refs, excluding unrelated navigation and recommendations.
 raw=(PROBES/'riverisland-best.txt').read_text();s=re.search(r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>',raw,re.S)
 props=json.loads(s[1])['props'];state=props['apolloState'];listing=next(v for v in state.values() if isinstance(v,dict) and v.get('__typename')=='ProductListingData')
 assert props['pageProps']['variables']['path']=='women/store-bestsellers'
 collection='https://www.riverisland.com/us/c/women/store-bestsellers'
 for ref in listing['listProducts'][:40]:
  p=state[ref['id']];targets.append(('river-island','women',urljoin(collection,p['productPageUrl']),collection))
 # Fashion Nova labels actual main-grid anchors as product-card-link.
 raw=(PROBES/'fashionnova-best-html.txt').read_text()
 for tag in re.findall(r'<a\b[^>]+>',raw):
  attrs=dict(re.findall(r'([\w-]+)=["\']([^"\']*)["\']',tag))
  if attrs.get('data-testid')=='product-card-link':
   url=urljoin('https://www.fashionnova.com',html.unescape(attrs['href']))
   targets.append(('fashionnova','women',url,'https://www.fashionnova.com/collections/nova-best-sellers'))
  if sum(t[0]=='fashionnova' for t in targets)>=50:break
 records=collections.defaultdict(list);failures=[];seen=set()
 for store,dept,url,collection in targets:
  if url in seen:continue
  seen.add(url)
  key=hashlib.sha256(url.encode()).hexdigest()[:24];dest=ROOT/'bestseller-pages'/(key+'.html');dest.parent.mkdir(exist_ok=True)
  try:
   source=dest.read_text() if dest.exists() else fetch(url)
   if not dest.exists():dest.write_text(source)
   row=extract_page(source,url,store,dept)
   if row:
    if re.search(r"\b(men['’]?s?|boys?|girls?|kids?|baby)\b",row['title'],re.I):continue
    row['tags']=['Retailer best sellers'];row['trendSources']=[collection];row['sourceCollection']=collection;records[store].append(row)
  except PermissionError as e:failures.append({'store':store,'error':str(e)});break
  except Exception as e:failures.append({'store':store,'url':url,'error':str(e)[:150]})
  if len(seen)%10==0:print(json.dumps({'bestsellerPages':len(seen),'collected':{s:len(v) for s,v in records.items()}}),flush=True)
  time.sleep(.15)
 for store,rows in records.items():
  file=ROOT/store/'products.json';old=json.loads(file.read_text()) if file.exists() else []
  merged={p['url']:p for p in old}
  for p in rows:merged[p['url']]=p
  save(store,list(merged.values()))
 return {'counts':{s:len(v) for s,v in records.items()},'failures':failures}
if __name__=='__main__':
 result={'feeds':read_feeds(),'bestsellers':bestsellers(),'paidSpendUSD':0,'published':False,'at':NOW}
 (ROOT/'style-expansion-report.json').write_text(json.dumps(result,indent=2));print(json.dumps(result),flush=True)
