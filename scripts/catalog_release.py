#!/usr/bin/env python3
"""Normalize existing source snapshots into the active Storage catalog contract.
No stock gates, new retailer requests, paid APIs or publication in this script.
"""
import argparse, collections, datetime, hashlib, html, json, re
from catalog_image_quality import product_photo_url
from pathlib import Path
from urllib.parse import urljoin,urlsplit,parse_qs
ROOT=Path('output/catalog-integration-2026-11-15')
OUT=Path('output/for-you-release-2026-11-15')
BRANDS={'meshki':'MESHKI','ohpolly':'Oh Polly','plt':'PrettyLittleThing','boohoo':'boohoo','gap':'Gap','prada':'Prada','miumiu':'Miu Miu','houseofcb':'House of CB','balenciaga':'Balenciaga','river-island':'River Island','dynamite':'Dynamite','fashionnova':'Fashion Nova','hm':'H&M','amiri':'AMIRI','balmain':'Balmain','rickowens':'Rick Owens','puma':'Puma','nike':'Nike','nike-footwear':'Nike','adidas':'Adidas','newbalance':'New Balance','timberland':'Timberland','lulus':'Lulus','levis':"Levi's",'mango':'Mango','gucci':'Gucci','chromehearts':'Chrome Hearts','uniqlo':'UNIQLO','stevemadden':'Steve Madden','dolcevita':'Dolce Vita','ninewest':'Nine West','birdies':'Birdies'}
BRANDS.update({'converse':'Converse','asics':'ASICS','reebok':'Reebok','vans':'Vans','saucony':'Saucony','jordan':'Jordan','clarks':'Clarks'})
BRANDS.update({'quay':'QUAY','lespecs':'Le Specs','illesteva':'Illesteva','diff':'DIFF Eyewear'})
BRANDS.update({'skims':'SKIMS','princesspolly':'Princess Polly','whitefox':'White Fox','represent':'Represent','fearofgod':'Fear of God','cultgaia':'Cult Gaia','selfportrait':'Self-Portrait','alexanderwang':'Alexander Wang','kith':'Kith','jaded':'Jaded London'})
STOCKISTS={'sizeca','nrml','solestop','livestock'}
SOURCE_BRANDS={'Nike','Jordan','Adidas','New Balance','Puma','ASICS','Converse','Vans','Reebok','Saucony','Clarks'}
KIDS=re.compile(r'\b(?:kids?|children|toddler|babies|baby|junior|boys?|girls?|youth|infant)\b',re.I)
SHOES=re.compile(r'\b(?:shoes?|sneakers?|trainers?|loafers?|pumps?|sandals?|mules?|heels?|wedges?|flats?|slides?|flip[- ]flops?|slippers?|clogs?|espadrilles?|boots?(?![-\s]?cut)|cloudnova)\b',re.I)
CATS=[('dresses',r'\bdress(?:es)?\b(?![- ](?:shirts?|pants|trousers?|shoes?|boots?|pumps?|sandals?|heels?|wedges?|mules?|flats?))'),('sets',r'\b(?:sets?|co-?ords?|two[- ]piece)\b'),('jumpsuits',r'\b(?:jumpsuits?|rompers?|playsuits?|overalls)\b'),('jeans',r'\b(?:jeans?|denim (?:pants|trousers))\b'),('skirts',r'\b(?:skirts?|skorts?)\b'),('trousers',r'\b(?:trousers?|pants|shorts|leggings?|joggers?|sweatpants)\b'),('outerwear',r'\b(?:jackets?|coats?|blazers?|vests?|gilets?|waistcoats?|parkas?)\b'),('tops',r'\b(?:shirts?|t[- ]?shirts?|tees?|tops?|blouses?|bodysuits?|corsets?|bustiers?|cardigans?|jumpers?|sweaters?|hoodies?|sweatshirts?|tank|polo|jerseys?|knitwear)\b')]
def text(v):
 if isinstance(v,list):v=' '.join(map(str,v))
 return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' ',str(v or '')))).strip()
def urls(v,base):
 if isinstance(v,str):v=[v]
 if isinstance(v,dict):v=v.get('images') or v.get('large') or v.get('medium') or v.get('small') or []
 result=[]
 for i in v or []:
  if isinstance(i,dict):i=i.get('attachmentAssetPath') or i.get('url') or i.get('absURL') or i.get('desktop') or i.get('source')
  if isinstance(i,str):
   i=product_photo_url(urljoin(base,i))
   if i.startswith('https://') and i not in result:result.append(i)
 return result[:12]
def footwear_type(p):
 if p.get('footwearType'):return p['footwearType']
 identity=' '.join([text(p.get('productType')),text(p.get('title')),text(p.get('description'))[:600],urlsplit(p.get('url','')).path])
 for kind,pattern in [('wedge',r'\bwedges?\b'),('slipper',r'\bslippers?\b'),('pump',r'\bpumps?\b'),('flat',r'\b(flats?|ballet|ballerinas?)\b'),('loafer',r'\bloafers?\b'),('boot',r'\bboots?\b'),('sneaker',r'\b(sneakers?|trainers?|cloudnova)\b'),('sandal',r'\b(sandals?|slides?|flip[- ]flops?)\b'),('heel',r'\bheels?\b')]:
  if re.search(pattern,identity,re.I):return kind
 return None

def category(p):
 identity=' '.join([text(p.get('productType')),text(p.get('title'))])
 identity=re.sub(r'\bpant\b','pants',identity,flags=re.I)
 identity=re.sub(r'\bcap[- ]sleeve\b','',identity,flags=re.I)
 context=identity+' '+urlsplit(p.get('url','')).path
 if KIDS.search(context):return None
 if p.get('footwearType'):return 'footwear'
 if p.get('accessoryType')=='sunglasses':return 'accessories'
 if text(p.get('productType')).lower() in ('accessories','jewelry','jewellery','bags'):return 'accessories'
 if re.search(r'\b(?:bra|knickers?|thongs?|panties|underwear|lingerie|socks?)\b',identity,re.I):return None
 # Prefer a clothing identity over styling accessories mentioned in its title.
 for label,pattern in CATS:
  if re.search(pattern,identity,re.I):
   # Jewelry bundles use "set" too. Keep them out of clothing and Trending;
   # a real garment identity still wins over decorative ring/chain details.
   if label=='sets' and re.search(r'\b(?:earrings?|bracelets?|necklaces?|jewelry|jewellery|rings?)\b',identity,re.I):
    for garment,garment_pattern in CATS:
     if garment!='sets' and re.search(garment_pattern,identity,re.I):return garment
    return 'accessories'
   return label
 if re.search(r'\b(?:handbags?|bags?|jewelry|jewellery|necklaces?|earrings?|bracelets?|rings?|scarves|scarf|belts?|hats?|caps?|sunglasses|hair clips?)\b',identity,re.I):return 'accessories'
 if re.search(r'\b(?:bra|knickers?|thongs?|panties|underwear|lingerie|socks?)\b',identity,re.I):return None
 if SHOES.search(context):return 'footwear'
 return None

def normalize(store,p,country='US',collected=None):
 if p.get('excluded') or p.get('requestedColorMismatch') or p.get('classification')=='children':return None
 if p.get('classification') not in (None,'adult-clothing') and category(p) not in ('accessories','footwear'):return None
 url=p.get('url','');title=text(p.get('title') or p.get('name'))
 if not url.startswith('https://') or not title:return None
 # Only explicit departments or known adult-only retailer scopes.
 department=p.get('department')
 if store in ('meshki','ohpolly','plt','houseofcb','miumiu','dynamite'):department='women'
 if store=='boohoo':
  gender=' '.join(str(v.get('attributes',{}).get('gender','')) for v in p.get('variants',[])[:2]).lower()
  department='women' if 'female' in gender else 'men' if 'male' in gender else None
 if store=='prada':department='men' if str(p.get('id','')).startswith('U') else 'women' if str(p.get('id','')).startswith('P') else None
 desc=text(p.get('description'));images=urls(p.get('images') or p.get('sourceImages'),url)
 price=p.get('price');currency=p.get('currency');color=p.get('color') or ''
 if store in ('meshki','ohpolly'):
  v=next(iter(p.get('variants',[])),{});price=v.get('price');currency=v.get('currency')
 if store in ('plt','boohoo'):
  variants=p.get('variants',[]);requested=parse_qs(urlsplit(url).query).get('colour',[None])[0]
  chosen=next((v for v in variants if requested and requested.casefold() in [str(v.get('color','')).casefold(),str(v.get('colorCode','')).casefold()]),None) if requested else next(iter(variants),None)
  if not chosen:return None
  # For a canonical page without a color query, explicitly bind the chosen color.
  if not requested and chosen.get('colorCode'):url+=('&' if '?' in url else '?')+'colour='+str(chosen['colorCode']).replace(' ','%20')
  price=chosen.get('price');currency=chosen.get('currency');color=chosen.get('color');images=urls(chosen.get('images'),url)
 if store=='gap':
  styles=list(p.get('styleFacts',{}).values());hier=' '.join(json.dumps(s.get('merchandise_hierarchy',{})) for s in styles)
  if KIDS.search(hier) or '3P ' in hier:return None
  department='women' if re.search(r'WOMEN',hier,re.I) else 'men' if re.search(r'\bMENS?\b',hier,re.I) else None
  choice=p.get('id');images=urls([i for i in p.get('images',[]) if i.get('colorId')==choice],url)
  # Bind price and color to the selected photo choice using its SKU prefix.
  selected=[v for v in p.get('variants',[]) if str(v.get('id','')).startswith(str(choice))]
  if not selected:return None
  color=selected[0].get('color')
  prices={(str(v.get('price')),v.get('currency')) for v in selected}
  if len(prices)!=1:return None
  price,currency=next(iter(prices))
  desc=' '.join(text(b) for s in styles for h in s.get('copy_headers',[]) for b in h.get('bullets',[]))
 if store=='houseofcb':
  media=p.get('images',{}).get('images',[])
  images=urls([{'url':'https://d166chel5lrjm5.cloudfront.net/images'+v['desktop']} for v in media if isinstance(v,dict) and isinstance(v.get('desktop'),str) and v['desktop'].startswith('/detailed/')],url)
 if store in ('prada','miumiu'):
  entry=next((v for v in p.get('priceEntries',[]) if v.get('usage')=='Offer'),None)
  if not entry:entry=next(iter(p.get('priceEntries',[])),{})
  price=entry.get('value');currency='USD' if '/us/en/' in url else None
  color=next((v.get('color') for v in p.get('colorVariants',[]) if v.get('isSelected') or v.get('partNumber')==p.get('id')),None)
 if store=='balenciaga':
  price=p.get('price',{}).get('value');currency=p.get('price',{}).get('currency');color=next((v.get('displayValue') for v in p.get('colors',[]) if v.get('selected')),None)
 if store=='fashionnova' and p.get('sizes'):
  price=p['sizes'][0].get('price');currency=p['sizes'][0].get('currency');country=p.get('market',country)
 if department not in ('men','women') or currency!=('USD' if country=='US' else 'CAD'):return None
 try:amount=float(price)
 except (ValueError,TypeError):return None
 if not 0<amount<100000 or not images:return None
 if store=='fashionnova' and p.get('color'):
  requested=parse_qs(urlsplit(url).query).get('color',[None])[0]
  if requested and requested.lower().replace('-',' ') != str(p['color']).lower().replace('-',' '):return None
 cat=category({**p,'title':title})
 if not cat:return None
 # Keep the ID transport namespace understood by existing installed clients.
 # Actual provenance is direct_catalog, never represented as an Apify run.
 # Explicitly shared sunglasses need distinct department IDs for installed
 # clients that filter one department per offer. Other existing IDs stay stable.
 identity=store+'|'+country+'|'+url+('|'+department if p.get('sharedDepartmentOffer') else '')
 ident='apify_direct_'+hashlib.sha256(identity.encode()).hexdigest()[:24]
 brand='Steve Madden' if store=='fashionnova' and re.match(r'^Steve\s+Madden\b',title,re.I) else BRANDS.get(store,store)
 if store in STOCKISTS|{'nike'} and p.get('brand') in SOURCE_BRANDS:brand=p['brand']
 return dict(id=ident,title=title,brand=brand,price=f'{amount:.2f}',currency=currency,priceNumeric=amount,
  image=images[0],url=url,description=desc[:5000] or None,source='direct_catalog',enriched=True,enrichedData={'images':images},
  catalog=dict(adult=True,department=department,country=country,currency=currency,retailer=store,collectedAt=collected or p.get('collectedAt') or datetime.datetime.now(datetime.timezone.utc).isoformat(),descriptionSource='retailer' if desc else 'not_provided',category=cat,footwearType=footwear_type(p) if cat=='footwear' else None,currentColor=color or None,trendSources=p.get('trendSources',[]),sourceCollection=p.get('sourceCollection'),kind=cat if cat in ('footwear','accessories') else 'clothing',trendSignals=[t for t in p.get('tags',[]) if re.search(r'\bbest[\s_-]?sellers?\b|\btrending\b|\bviral\b|\bpopular\b',t,re.I)][:8]))

def local_records():
 for store in ('meshki','ohpolly'):
  for country in ('US','CA'):
   file=ROOT/store/country/'20261115T052646Z-pass2/products.json'
   if file.exists():
    for p in json.loads(file.read_text()):yield store,country,p,p.get('collectedAt')
 for store in ('plt','boohoo','gap','prada','miumiu','houseofcb'):
  for file in sorted((ROOT/store/'US/initial-full/products').glob('*.json')):
   d=json.loads(file.read_text())
   if d.get('result')=='extracted':yield store,'US',d['product'],d.get('collectedAt')
 for country in ('US','CA'):
  for file in sorted((ROOT/'balenciaga'/country/'pass2/products').glob('*.json')):
   p=json.loads(file.read_text())
   if p.get('ok'):yield 'balenciaga',country,p,p.get('collectedAt')
 for store in ('river-island','dynamite'):
  file=Path('output/direct-collection-test-2026-11-14')/store/'products.json'
  for p in json.loads(file.read_text()):yield store,'US',p,p.get('collectedAt')
 file=Path('output/direct-store-smoke-test-2026-11-14/products.json')
 for p in json.loads(file.read_text()):yield 'fashionnova','CA',p,None
 for store in Path('output/catalog-expansion-2026-11-15').glob('*/products.json'):
  for p in json.loads(store.read_text()):yield store.parent.name,p.get('country','US'),p,p.get('collectedAt')
 # Retain the independently staged men's sources on subsequent normalization.
 file=Path('output/mens-catalog-2026-11-15/source-records.json')
 if file.exists():
  for store,records in json.loads(file.read_text()).items():
   for p in records:yield store,p.get('country','US'),p,p.get('collectedAt')

 file=Path('output/mens-style-expansion-2026-11-15/source-records.json')
 if file.exists():
  for p in json.loads(file.read_text()):yield p['store'],p.get('country','US'),p,p.get('collectedAt')

 file=Path('output/sunglasses-expansion-2026-11-15/source-records.json')
 if file.exists():
  for p in json.loads(file.read_text()):yield p['store'],p['country'],p,p.get('collectedAt')

 file=Path('output/brand-expansion-2026-11-15/source-records.json')
 if file.exists():
  for p in json.loads(file.read_text()):yield p['store'],p['country'],p,p.get('collectedAt')

def balance(items):
 buckets=collections.defaultdict(lambda:collections.defaultdict(list))
 # Each department needs its own allowance; a large women's collection must
 # not consume the same retailer's men's quota before it reaches publication.
 for p in items:buckets[(p['catalog']['retailer'],p['catalog'].get('department','all'))][p['catalog'].get('footwearType') or p['catalog']['category']].append(p)
 queues={}
 for retailer,categories in buckets.items():
  for group in categories.values():group.sort(key=lambda p:(-bool(p['catalog'].get('trendSignals')),-len(p['enrichedData']['images']),p['id']))
  queue=[]
  while any(categories.values()):
   for cat in sorted(categories):
    if categories[cat]:queue.append(categories[cat].pop(0))
  # The expanded men's sneaker assortment needs room for real colorways.
  cap=120 if queue and queue[0]['catalog'].get('kind')=='footwear' and retailer[1]!='men' else 400
  queues[retailer]=queue[:cap]
 result=[]
 while any(queues.values()):
  for retailer in sorted(queues):
   if queues[retailer]:result.append(queues[retailer].pop(0))
 return result

def main():
 OUT.mkdir(parents=True,exist_ok=True);items={};rejects=collections.Counter()
 for store,country,p,collected in local_records():
  try:item=normalize(store,p,country,collected)
  except Exception as e:rejects[store+':'+type(e).__name__]+=1;continue
  if item:items[item['id']]=item
  else:rejects[store]+=1
 selected=[]
 for country in ('US','CA'):
  for kind in ('clothing','footwear','accessories'):
   selected+=balance([p for p in items.values() if p['catalog']['country']==country and p['catalog']['kind']==kind])
 (OUT/'candidates.json').write_text(json.dumps(selected,indent=2))
 report=dict(createdAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),eligible=len(items),selected=len(selected),byRetailer=dict(collections.Counter((p['catalog']['country']+':'+p['catalog']['retailer']) for p in selected)),byCategory=dict(collections.Counter(p['catalog']['category'] for p in selected)),excluded=dict(rejects),published=False)
 (OUT/'normalization-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=='__main__':main()
