import sys,json,xml.etree.ElementTree as E,re,argparse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path('scripts').resolve()))
from catalog_integrations import Transport,save,now
parser=argparse.ArgumentParser(description='Discover public retailer product sitemaps; no publication')
parser.add_argument('--root',type=Path,default=Path('output/catalog-integration-2026-11-15'))
args=parser.parse_args()
ROOT=args.root/'discovery'
SITES={
 'prada-us':['https://www.prada.com/sitemap_index_0.xml'],
 'prada-ca':['https://www.prada.com/sitemap_index_0.xml'],
 'miumiu-us':['https://www.miumiu.com/sitemap_index_0.xml'],
 'miumiu-ca':['https://www.miumiu.com/sitemap_index_0.xml'],
 'gap-us':['https://www.gap.com/native-product-sitemap.xml'],
 'houseofcb':['https://app.houseofcb.com/sitemap.xml'],
 'plt':['https://www.prettylittlething.us/robots.txt'],
 'boohoo':['https://us.boohoo.com/robots.txt'],
}
CLOTHING=re.compile(r'\b(dress|gown|skirt|top|shirt|sweater|cardigan|knitwear|hoodie|sweatshirt|pants|trousers|jeans|shorts|jacket|coat|blazer|romper|playsuit|jumpsuit|bodysuit|leggings|corset|vest|tank|tee|bikini)\b',re.I)
CHILD=re.compile(r'\b(kids?|baby|babies|toddler|children|boys?|girls?)\b',re.I)
def run(pair):
 key,seeds=pair;folder=ROOT/key;folder.mkdir(parents=True,exist_ok=True);transport=Transport(folder);seen=set();links=set();maps=[];errors=[];queue=list(seeds)
 while queue:
  u=queue.pop(0)
  if u in seen:continue
  seen.add(u)
  try:
   b=transport.get(u).content
   if u.endswith('/robots.txt'):
    children=re.findall(r'^Sitemap:\s*(https://\S+/products-\d+\.xml)\s*$',b.decode(),re.M|re.I)
    if not children:raise ValueError('No advertised product sitemap shards')
    queue.extend(children);maps.append(dict(url=u,root='robots-advertised-product-maps',count=len(children)));continue
   t=E.fromstring(b);loc=[x.text for x in t.findall('.//{*}loc')];maps.append(dict(url=u,root=t.tag,count=len(loc)))
   if t.tag.endswith('sitemapindex'):
    if key.startswith(('prada-','miumiu-')):
     region=key.rsplit('-',1)[1].upper();queue.extend(x for x in loc if re.search(r'/sitemap_product_'+region+r'_en_\d+\.xml$',x))
    else:queue.extend(x for x in loc if (key not in ['plt','boohoo']or'/products-'in x)and'stores'not in x and'category'not in x)
   else:links.update(loc)
  except Exception as e:errors.append(dict(url=u,error=str(e)))
 reserved={'about-us','careers','collections','contact','delivery','returns','privacy-policy','terms-and-conditions','terms-of-service','store-locator','gift-cards','modern-slavery-statement','size-guide'}
 def house_product(u):
  from urllib.parse import urlsplit
  path=urlsplit(u).path.strip('/')
  return '-'in path and path not in reserved and not any(path.startswith(p)for p in ['account','login','wishlist','cart','checkout','contact','category','collections','stores','terms','privacy','returns','delivery','faq'])
 product=[u for u in links if '/product/'in u or'/p/'in u or'product.do?'in u or(key.startswith('balenciaga')and u.endswith('.html'))or(key=='houseofcb'and house_product(u))]
 candidates=[u for u in product if CLOTHING.search(u.replace('-',' '))and not CHILD.search(u.replace('-',' '))]
 # Retailer-owned label in marketplace catalogs; other vendor products remain in raw discovery only.
 if key=='boohoo':candidates=[u for u in candidates if '/product/boohoo-'in u]
 if key=='plt':candidates=[u for u in candidates if '/product/prettylittlething-'in u or re.search(r'_plt\d+',u,re.I)]
 result=dict(key=key,checkedAt=now(),discoveryComplete=not errors and bool(product),maps=maps,errors=errors,rawURLs=len(links),productURLs=len(product),adultClothingCandidates=len(candidates),note='URL classification is provisional; product age/category and all variants still require detail validation.')
 save(folder/'all-links.json',sorted(links));save(folder/'product-links.json',sorted(product));save(folder/'candidate-links.json',sorted(candidates));save(folder/'report.json',result);print(json.dumps({k:v for k,v in result.items()if k not in ['maps','note']}),flush=True);return result
with ThreadPoolExecutor(max_workers=3)as ex:reports=list(ex.map(run,SITES.items()))
save(ROOT/'report.json',reports)
