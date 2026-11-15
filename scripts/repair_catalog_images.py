#!/usr/bin/env python3
"""Repair known image rendition issues; verify replacements before publication.
No generated detail, artificial sharpening, product scraping or paid APIs.
"""
import concurrent.futures,datetime,json,re,threading
from pathlib import Path
from urllib.parse import urlsplit
import requests
from PIL import ImageFile
from catalog_image_quality import product_photo_url,gallery
ROOT=Path('output/for-you-release-2026-11-15');OUT=Path('output/catalog-photo-quality-2026-11-15');OUT.mkdir(exist_ok=True)
locks={};guard=threading.Lock()
def usable(c):return c.get('ok') and min(c.get('width',0),c.get('height',0))>=500 and max(c.get('width',0),c.get('height',0))>=600

def check(url):
 host=urlsplit(url).hostname
 with guard:lock=locks.setdefault(host,threading.Semaphore(3))
 try:
  with lock,requests.get(url,stream=True,timeout=(8,20),headers={'User-Agent':'GlookCatalogResearch/1.0'}) as response:
   if response.status_code!=200:return url,{'ok':False,'status':response.status_code}
   p=ImageFile.Parser();n=0
   for chunk in response.iter_content(8192):
    p.feed(chunk);n+=len(chunk)
    if p.image:return url,{'ok':True,'width':p.image.width,'height':p.image.height}
    if n>160000:break
   return url,{'ok':False,'error':'No image header'}
 except Exception as e:return url,{'ok':False,'error':str(e)[:140]}

def river_assets():
 assets={}
 for file in Path('output/catalog-expansion-2026-11-15/bestseller-pages').glob('*.html'):
  for url in re.findall(r'https://images\.riverisland\.com/image/upload/t_ProductImagePortraitLarge/[^\s<>"\\]+',file.read_text()):
   key=url.rsplit('/',1)[-1];assets[key]=url
 return assets

def replacement(url,assets):
 url=product_photo_url(url);u=urlsplit(url)
 if u.hostname=='us.balmain.com' and '/cdn/shop/' in u.path:url=url.replace('_grande.','.')
 if u.hostname=='static.nike.com' and '/a/images/t_default/' in u.path:url=url.replace('/t_default/','/t_PDP_1728_v1/')
 if u.hostname=='images.riverisland.com' and '/is/image/RiverIsland/' in u.path:
  m=re.search(r'(\d{6,}_(?:main|rollover|back|alt\d+))$',u.path)
  if m and m[1] in assets:url=assets[m[1]]
 return url

def main():
 items=json.loads((ROOT/'prepared-products.json').read_text());original=[dict(p) for p in items];assets=river_assets()
 checks=json.loads((ROOT/'photo-checks.json').read_text());cache=OUT/'replacement-checks.json'
 prior_checks=json.loads(cache.read_text()) if cache.exists() else {}
 checks.update(prior_checks)
 plans=[];verify=set();changes=0;removed_duplicates=0
 for p in items:
  before=[p['image'],*p['enrichedData']['images']];unique_before=list(dict.fromkeys(before))
  after=gallery([replacement(url,assets) for url in unique_before]);changes+=sum(replacement(url,assets)!=url for url in unique_before);removed_duplicates+=len(unique_before)-len(after)
  for url in after:
   if url not in checks and (url not in unique_before or not usable(checks.get(p['image'],{}))):verify.add(url)
  plans.append((p,after))
 pending=sorted(verify);print(json.dumps({'replacementURLs':changes,'duplicateViewsRemoved':removed_duplicates,'checksNeeded':len(pending)}),flush=True)
 newchecks=dict(prior_checks)
 with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
  for i,(url,result) in enumerate(pool.map(check,pending)):
   checks[url]=newchecks[url]=result
   if i%75==0:cache.write_text(json.dumps(newchecks));print(json.dumps({'verified':i+1,'total':len(pending)}),flush=True)
 cache.write_text(json.dumps(newchecks,indent=2));good=[];removed=[];changed_products=0
 for p,photos in plans:
  photos=[url for url in photos if url not in checks or usable(checks[url])]
  if not photos:removed.append({'id':p['id'],'brand':p['brand'],'title':p['title']});continue
  if p['image']!=photos[0] or p['enrichedData']['images']!=photos:changed_products+=1
  p['image']=photos[0];p['enrichedData']['images']=photos
  c=checks.get(p['image'])
  if c:p['catalog']['heroImageQuality']={k:c[k] for k in ('width','height') if k in c}
  good.append(p)
 report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'beforeProducts':len(items),'afterProducts':len(good),'changedProducts':changed_products,'replacementURLs':changes,'duplicateViewsRemoved':removed_duplicates,'replacementChecks':len(pending),'failedOrSmallReplacementImages':sum(not usable(c) for c in newchecks.values()),'removedProducts':removed,'published':False}
 (OUT/'repair-report.json').write_text(json.dumps(report,indent=2));(ROOT/'products.json').write_text(json.dumps(good,indent=2));(OUT/'repaired-products.json').write_text(json.dumps(good,indent=2));print(json.dumps(report),flush=True)
if __name__=='__main__':main()
