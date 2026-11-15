#!/usr/bin/env python3
"""Link verified color offers using retailer style identities, never fuzzy titles alone."""
import collections,concurrent.futures,hashlib,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from catalog_release import normalize
from repair_catalog_images import check,usable
ROOT=Path('output/for-you-release-2026-11-15');RAW=Path('output/catalog-integration-2026-11-15');EXP=Path('output/catalog-expansion-2026-11-15');OUT=Path('output/catalog-colors-2026-11-15');OUT.mkdir(exist_ok=True)
class Families:
 def __init__(self):self.parents={}
 def find(self,x):
  self.parents.setdefault(x,x)
  if self.parents[x]!=x:self.parents[x]=self.find(self.parents[x])
  return self.parents[x]
 def union(self,a,b):self.parents[self.find(b)]=self.find(a)

def key(store,country,url):
 u=urlsplit(url)
 return (store,country,u.path,parse_qs(u.query).get('pid',[''])[0] if store=='gap' else '')
def title_color(title):
 if ' - ' in title:return title.rsplit(' - ',1)
 if ' in ' in title:return title.rsplit(' in ',1)
 return title,None

def simple_family(store,p):
 title=p.get('title','');base,color=title_color(title)
 sku=str(next(iter(p.get('variants',[])),{}).get('sku',''))
 if store=='meshki' and re.match(r'^[A-Z]+\d+[A-Z0-9]*-',sku) and color:return 'sku:'+sku.split('-')[0]+':'+base.lower(),color
 if store=='ohpolly' and '__' in sku and color:return 'sku:'+sku.split('__')[0]+':'+base.lower(),color
 if store in ('plt','boohoo') and p.get('id'):return 'parent:'+str(p['id']),None
 if store=='gap':
  styles=p.get('styleFacts',{});choice=str(p.get('id',''))
  matches=[str(s.get('style_id') or sid) for sid,s in styles.items() if choice.startswith(str(s.get('style_id') or sid))]
  if matches:return 'style:'+max(matches,key=len),None
 if store in ('stevemadden','dolcevita','ninewest'):
  tags=p.get('tags',[]);titlekey=re.sub('[^a-z0-9]','',title.lower())
  groups=[t.split('_',1)[1] for t in tags if t.startswith('YGroup_')]
  groups += [t.strip('*') for t in tags if t.startswith('*') and t.endswith('*')]
  groups=[g for g in groups if len(g)>2 and titlekey.startswith(re.sub('[^a-z0-9]','',g.lower()))]
  if groups:return 'retailer-group:'+max(groups,key=len).lower(),p.get('color')
 if store=='birdies' and color:
  parts=sku.split('-')
  if len(parts)>=4:return 'sku:'+'-'.join(parts[:2])+':'+base.lower(),color
 if store=='fashionnova':return 'product-path:'+urlsplit(p['url']).path,p.get('color')
 return None,None

def main():
 products=json.loads((ROOT/'prepared-products.json').read_text());existing={p['id'] for p in products}
 # Include the screenshot's already-collected Black/Olive choices after checking
 # their actual galleries. No size/stock lookup and no new retailer scraping.
 extras=[]
 for country in ('US','CA'):
  data=json.loads((RAW/'meshki'/country/'20261115T052646Z-pass2/products.json').read_text())
  for p in data:
   if 'Milasandra Pleated Knit Dress - ' in p['title']:
    row=normalize('meshki',p,country,p.get('collectedAt'))
    if row and row['id'] not in existing:extras.append(row);existing.add(row['id'])
 urls=sorted({u for p in extras for u in p['enrichedData']['images']});checks={}
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  checks=dict(pool.map(check,urls))
 for p in extras:
  images=[u for u in p['enrichedData']['images'] if usable(checks[u])]
  if not images:continue
  p['image']=images[0];p['enrichedData']['images']=images;p['catalog']['heroImageQuality']={k:checks[images[0]][k] for k in ('width','height')};products.append(p)
 lookup=collections.defaultdict(list)
 for p in products:lookup[key(p['catalog']['retailer'],p['catalog']['country'],p['url'])].append(p)
 families=Families();nodes={};hexes={}
 def consume(store,country,p):
  candidates=lookup.get(key(store,country,p.get('url','')),[])
  if not candidates:return
  if store in ('miumiu','prada','balenciaga'):
   node=str(p.get('id',''))
   if not node:return
   root=store+':'+country+':'+node
   for v in p.get('colors',[]) if store=='balenciaga' else p.get('colorVariants',[]):
    peer=v.get('variationGroupID') if store=='balenciaga' else v.get('partNumber')
    if peer:families.union(root,store+':'+country+':'+str(peer))
    if v.get('selected') or v.get('isSelected') or str(peer)==node:
     value=v.get('hexaColor') or v.get('hexCode')
     if value and re.fullmatch('#?[0-9a-fA-F]{6}',value):hexes[root]='#'+value.lstrip('#')
   for current in candidates:nodes[current['id']]=root
   return
  group,label=simple_family(store,p)
  if not group:return
  node=store+':'+country+':'+group
  for current in candidates:
   nodes[current['id']]=node
   if not current['catalog'].get('currentColor') and label:current['catalog']['currentColor']=label
 for store in ('meshki','ohpolly'):
  for country in ('US','CA'):
   file=RAW/store/country/'20261115T052646Z-pass2/products.json'
   if file.exists():
    for p in json.loads(file.read_text()):consume(store,country,p)
 for store in ('plt','boohoo','gap','miumiu','prada'):
  for file in (RAW/store/'US/initial-full/products').glob('*.json'):
   p=json.loads(file.read_text()).get('product')
   if p:consume(store,'US',p)
 for country in ('US','CA'):
  for file in (RAW/'balenciaga'/country/'pass2/products').glob('*.json'):consume('balenciaga',country,json.loads(file.read_text()))
 for store in ('stevemadden','dolcevita','ninewest','fashionnova'):
  file=EXP/store/'products.json'
  if file.exists():
   for p in json.loads(file.read_text()):consume(store,p.get('country','US'),p)
 file=EXP/'probes/birdies-all.txt'
 if file.exists():
  for p in json.loads(file.read_text())['products']:consume('birdies','US',{**p,'url':'https://birdies.com/products/'+p['handle']})
 groups=collections.defaultdict(list)
 for p in products:
  node=nodes.get(p['id']);label=p['catalog'].get('currentColor')
  if not node or not label:continue
  c=p['catalog'];group='|'.join([families.find(node),c['department'],c['kind'],c['category']]);groups[group].append(p)
  if node in hexes:p['catalog']['currentColorHex']=hexes[node]
 linked=collections.Counter();group_count=0
 for group,rows in groups.items():
  labels={p['catalog']['currentColor'].casefold() for p in rows}
  if len(labels)<2:continue
  group_count+=1;ident='color_'+hashlib.sha256(group.encode()).hexdigest()[:24]
  names=list(dict.fromkeys(p['catalog']['currentColor'] for p in rows))
  for p in rows:p['catalog']['colorFamilyId']=ident;p['enrichedData']['colors']=names;linked[p['brand']]+=1
 (ROOT/'products.json').write_text(json.dumps(products,indent=2));(OUT/'products.json').write_text(json.dumps(products,indent=2))
 report={'products':len(products),'verifiedFamilyCount':group_count,'linkedOffers':sum(linked.values()),'byBrand':dict(linked),'additionalVerifiedOffers':len(products)-len(existing)+len(extras),'extraImageChecks':len(checks),'published':False}
 # Existing includes new normalized IDs; report actual additions against prior input.
 report['additionalVerifiedOffers']=len(products)-len(json.loads((ROOT/'prepared-products.json').read_text()))
 (OUT/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
if __name__=='__main__':main()
