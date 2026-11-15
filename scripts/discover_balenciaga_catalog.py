import sys,json,hashlib,argparse
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path('scripts').resolve()))
from catalog_integrations import Transport,save,now
parser=argparse.ArgumentParser(description='Follow adult ready-to-wear pagination')
parser.add_argument('--root',type=Path,default=Path('output/catalog-integration-2026-11-15'))
parser.add_argument('--fresh',action='store_true')
args=parser.parse_args()
R=args.root/'discovery'
class P(HTMLParser):
 def __init__(self):super().__init__();self.items={};self.next=None
 def handle_starttag(self,t,a):
  a=dict(a)
  if t=='a'and a.get('data-action')=='handlePLPProduct'and a.get('data-pid'):self.items[a['data-pid']]=a['href']
  if t=='a'and a.get('rel')=='next':self.next=a['href']
def run(market):
 key='balenciaga-'+market;folder=R/key;t=Transport(folder);products={};pages=[];errors=[]
 prior=folder/'report.json'
 if prior.exists() and not args.fresh:
  old=json.loads(prior.read_text());pages.extend(p for p in old.get('pages',[])if p['department']=='women');products.update({p['id']:p for p in json.loads((folder/'products.json').read_text())if p['department']=='women'})
 for dept in (['men']if products else ['women','men']):
  url=(f'https://www.balenciaga.com/en-{market}/women/ready-to-wear-for-women/view-all' if dept=='women' else f'https://www.balenciaga.com/en-{market}/men/ready-to-wear%C2%A0for-men/view-all-men-rtw');seen=set()
  for number in range(1,1000):
   try:
    response=t.get(url);p=P();p.feed(response.text);fp=tuple(p.items)
    if not fp:raise ValueError('Empty or inaccessible product grid')
    if fp in seen:raise ValueError('Repeated product grid; pagination did not advance')
    seen.add(fp);products.update({k:dict(id=k,url=urljoin(url,v),department=dept)for k,v in p.items.items()});pages.append(dict(department=dept,page=number,url=url,items=len(fp),hasNext=bool(p.next)));print(json.dumps(dict(key=key,dept=dept,page=number,items=len(fp))),flush=True)
    if not p.next:break
    url=urljoin(url,p.next)
   except Exception as e:errors.append(dict(url=url,error=str(e)));break
  else:errors.append(dict(error='Pagination safety limit; incomplete'))
 result=dict(key=key,checkedAt=now(),discoveryComplete=not errors,productURLs=len(products),adultClothingCandidates=len(products),pages=pages,errors=errors,source='Adult women and men ready-to-wear, following actual rel=next links')
 save(folder/'products.json',list(products.values()));save(folder/'candidate-links.json',[p['url']for p in products.values()]);save(folder/'report.json',result);print(json.dumps(dict(key=key,total=len(products),complete=not errors,errors=errors)),flush=True)
with ThreadPoolExecutor(max_workers=2)as ex:list(ex.map(run,['us','ca']))
