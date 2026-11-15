#!/usr/bin/env python3
"""Verify candidate hero photos with bounded streamed public image reads."""
from concurrent.futures import ThreadPoolExecutor,as_completed
import collections,io,json,threading,time
from pathlib import Path
import requests
from PIL import ImageFile
ROOT=Path('output/for-you-release-2026-11-15')
locks=collections.defaultdict(lambda:threading.Semaphore(2));guard=threading.Lock()
def check(p):
 url=p['image'];host=requests.utils.urlparse(url).hostname
 with guard:lock=locks[host]
 try:
  with lock:
   with requests.get(url,stream=True,timeout=(8,18),headers={'User-Agent':'GlookCatalogResearch/1.0'}) as r:
    if r.status_code!=200:return p,dict(ok=False,status=r.status_code,url=url)
    parser=ImageFile.Parser();total=0
    for part in r.iter_content(4096):
     parser.feed(part);total+=len(part)
     if parser.image:
      w,h=parser.image.size
      return p,dict(ok=min(w,h)>=500 and max(w,h)>=600,width=w,height=h,url=url)
     if total>=131072:break
  return p,dict(ok=False,error='Unrecognized photo header',url=url)
 except Exception as e:return p,dict(ok=False,error=str(e)[:120],url=url)
def main():
 items=json.loads((ROOT/'candidates.json').read_text());checks={};good=[]
 cache=ROOT/'photo-checks.json'
 if cache.exists():checks=json.loads(cache.read_text())
 pending=[]
 for p in items:
  if p['image'] in checks:
   if checks[p['image']]['ok'] and min(checks[p['image']].get('width',0),checks[p['image']].get('height',0))>=500 and max(checks[p['image']].get('width',0),checks[p['image']].get('height',0))>=600:good.append(p)
  else:pending.append(p)
 with ThreadPoolExecutor(max_workers=8) as pool:
  for i,future in enumerate(as_completed([pool.submit(check,p) for p in pending])):
   p,result=future.result();checks[p['image']]=result
   if result['ok']:good.append(p)
   if i%50==0:
    cache.write_text(json.dumps(checks));print(json.dumps({'checked':i+1,'pending':len(pending),'accepted':len(good)}),flush=True)
 cache.write_text(json.dumps(checks,indent=2))
 # Restore curated order after concurrent checks.
 ids={p['id'] for p in good};good=[p for p in items if p['id'] in ids]
 (ROOT/'products.json').write_text(json.dumps(good,indent=2))
 report={'candidates':len(items),'accepted':len(good),'rejected':len(items)-len(good),'byRetailer':dict(collections.Counter(p['catalog']['country']+':'+p['catalog']['retailer'] for p in good)),'published':False}
 (ROOT/'photo-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
if __name__=='__main__':main()
