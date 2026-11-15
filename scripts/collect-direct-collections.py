#!/usr/bin/env python3
"""Read-only retailer collection experiment. No Apify, secrets, or app publishing."""
import argparse, concurrent.futures, datetime, hashlib, html, io, json, math, pathlib, re, threading, time
from urllib.parse import urljoin, urlparse
import requests
from PIL import Image

ROOT=pathlib.Path('output/direct-collection-test-2026-11-14')
ROOT.mkdir(parents=True,exist_ok=True)
LOCAL=threading.local()
LOCK=threading.Lock()

def write_json(file,value):
 file.parent.mkdir(parents=True,exist_ok=True); temp=file.with_suffix(file.suffix+'.tmp');temp.write_text(json.dumps(value,indent=2));temp.replace(file)
def get(url,file=None):
 if file and file.exists():return file.read_bytes()
 if not hasattr(LOCAL,'session'):LOCAL.session=requests.Session()
 response=LOCAL.session.get(url,timeout=(10,30),headers={'User-Agent':'GlookCatalogResearch/1.0','Accept-Language':'en-US,en;q=0.9'})
 with LOCK:
  with (ROOT/'requests.jsonl').open('a')as log:log.write(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'url':url,'status':response.status_code,'bytes':len(response.content)})+'\n')
 if response.status_code in [401,403,429]:raise RuntimeError('blocked HTTP '+str(response.status_code))
 response.raise_for_status()
 if file:file.parent.mkdir(parents=True,exist_ok=True);file.write_bytes(response.content)
 time.sleep(.12)
 return response.content

def script_json(source,identifier):
 raw=re.search(r'<script[^>]*id="'+re.escape(identifier)+r'"[^>]*>(.*?)</script>',source,re.S)
 if not raw:raise ValueError('Missing '+identifier)
 return json.loads(raw[1])
def text(value):return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' ',value or ''))).strip()
def unique(values):return list(dict.fromkeys(x for x in values if x))
def blocked_category(categories,title):
 s=' '.join(categories).lower()
 if re.search(r'\b(kids?|baby|boys|girls|toddler|children|homeware|beauty|underwear|socks|pyjamas|pajamas|jewellery|jewelry|accessories|footwear|shoes|boots|bags|beanies|hats)\b',s):return True
 return False

def ri_listing(page):
 url='https://www.riverisland.com/us/c/men/just-arrived'+(''if page==1 else '?pg='+str(page))
 source=get(url,ROOT/'river-island'/'pages'/f'{page}.html').decode()
 data=script_json(source,'__NEXT_DATA__');state=data['props']['apolloState']
 variables=data['props']['pageProps']['variables']
 if variables['currentPage']!=page:raise ValueError('Pagination did not advance')
 listing=next(v for v in state.values()if isinstance(v,dict)and v.get('__typename')=='ProductListingData')
 products=[]
 for ref in listing['listProducts']:
  item=state[ref['id']];category=state[item['trackingCategoriesInfo']['id']]['categories'].get('json',[])
  products.append({'id':str(item['productId']),'title':item['displayName'],'url':urljoin(url,item['productPageUrl']),'categories':category})
 return {'page':page,'total':listing['totalCount'],'items':products}

def ri_product(item):
 try:
  source=get(item['url'],ROOT/'river-island'/'products'/f"{item['id']}.html").decode()
  data=script_json(source,'__NEXT_DATA__');state=data['props']['pageProps']['apolloClientCache']
  product=next(v for v in state.values()if isinstance(v,dict)and v.get('__typename')=='Product'and str(v.get('productId'))==item['id'])
  ld=[]
  for raw in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>',source,re.S):
   try:
    v=json.loads(raw)
    if isinstance(v,dict)and v.get('@type')=='Product':ld.append(v)
   except json.JSONDecodeError:pass
  offers=ld[0].get('offers',[])if ld else [];offers=[offers]if isinstance(offers,dict)else offers
  currency=offers[0].get('priceCurrency')if offers else None
  if currency!='USD':raise ValueError('US currency not verified')
  urls=unique(html.unescape(u)for u in re.findall(r'https://images\.riverisland\.com/image/upload/t_ProductImagePortraitMedium/[^\s<>"\\]+',source))
  urls=[u for u in urls if '/'+item['id']+'_'in u]
  if not urls:urls=unique(i.get('url')for i in product.get('images',[]))
  sizes=[]
  for v in product.get('variants',[]):
   size=next((d.get('value')for d in v.get('dimensions',[])if d.get('name')=='Size'),None)
   if size:sizes.append({'sku':v.get('id'),'size':size,'inStock':v.get('inventoryQuantity',0)>0,'reportedQuantity':v.get('inventoryQuantity')})
  swatches=product.get('swatchInfo',{}).get('swatchItems',[])if isinstance(product.get('swatchInfo'),dict)else []
  result={**item,'store':'River Island','country':'US','department':'men','adult':True,'description':text(product.get('description')),'materials':product.get('materialCompositionInfo'),'care':product.get('washCareInfo'),'color':product.get('colour'),'currency':currency,'price':float(offers[0]['price'])if offers and offers[0].get('price')else None,'inStock':product.get('isInStock'),'purchasable':product.get('purchasable'),'images':urls,'sizes':sizes,'colorVariants':swatches,'sourceCollection':'https://www.riverisland.com/us/c/men/just-arrived','collectedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
  if not result['description']or not urls:raise ValueError('Missing description or gallery')
  write_json(ROOT/'river-island'/'normalized'/f"{item['id']}.json",result)
  return {'ok':True,'product':result}
 except Exception as e:return {'ok':False,'id':item['id'],'url':item['url'],'error':str(e)}

def photos_for_product(product):
 checks=[]
 for i,url in enumerate(product['images']):
  if urlparse(url).scheme!='https':checks.append({'url':url,'ok':False,'error':'Not HTTPS'});continue
  file=ROOT/product['store'].lower().replace(' ','-')/'images'/product['id']/f'{i+1}.jpg'
  try:
   content=get(url,file);im=Image.open(io.BytesIO(content));dimensions=im.size;im.verify()
   checks.append({'url':url,'ok':True,'file':str(file.relative_to(ROOT)),'width':dimensions[0],'height':dimensions[1]})
  except Exception as e:
   if file.exists():file.unlink()
   checks.append({'url':url,'ok':False,'error':str(e)})
 product['photoChecks']=checks
 return product

def river():
 start=time.time();first=ri_listing(1);total=first['total'];page_count=math.ceil(total/40)
 if page_count>100:raise RuntimeError('Unexpected collection size; refusing unbounded crawl')
 pages=[first]
 for page in range(2,page_count+1):
  pages.append(ri_listing(page));print(json.dumps({'stage':'listing','store':'River Island','page':page,'pages':page_count}),flush=True)
 listing=unique([]);byid={}
 for page in pages:
  for item in page['items']:byid[item['id']]=item
 excluded=[x for x in byid.values()if blocked_category(x['categories'],x['title'])];selected=[x for x in byid.values()if not blocked_category(x['categories'],x['title'])]
 write_json(ROOT/'river-island'/'listing.json',{'advertisedTotal':total,'pages':[{'page':p['page'],'advertisedTotal':p['total'],'items':len(p['items'])}for p in pages],'uniqueFound':len(byid),'allItems':list(byid.values()),'excluded':excluded,'selected':selected,'collectionComplete':len(byid)==total})
 results=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
  for result in pool.map(ri_product,selected):
   results.append(result)
   if len(results)%20==0:print(json.dumps({'stage':'details','store':'River Island','done':len(results),'total':len(selected),'failed':sum(not r['ok']for r in results)}),flush=True)
 products=[x['product']for x in results if x['ok']];failures=[x for x in results if not x['ok']]
 write_json(ROOT/'river-island'/'products.json',products);write_json(ROOT/'river-island'/'failures.json',failures)
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
  checked=[]
  for product in pool.map(photos_for_product,products):
   checked.append(product)
   if len(checked)%20==0:print(json.dumps({'stage':'photos','store':'River Island','done':len(checked),'total':len(products)}),flush=True)
 write_json(ROOT/'river-island'/'products.json',checked)
 report={'store':'River Island','collection':'Men’s New Arrivals','url':'https://www.riverisland.com/us/c/men/just-arrived','market':'US','advertisedTotal':total,'uniqueFound':len(byid),'pages':page_count,'collectionComplete':len(byid)==total,'nonClothingExcluded':len(excluded),'selectedAdultClothing':len(selected),'detailsCollected':len(products),'detailFailures':len(failures),'imageUrls':sum(len(x['images'])for x in checked),'photosDownloaded':sum(c['ok']for x in checked for c in x['photoChecks']),'photoFailures':sum(not c['ok']for x in checked for c in x['photoChecks']),'productsWithAvailableSizes':sum(any(s['inStock']for s in x['sizes'])for x in checked),'productsWithColors':sum(bool(x['color'])for x in checked),'productsWithDescriptions':sum(bool(x['description'])for x in checked),'seconds':round(time.time()-start),'apifySpendUsd':0}
 write_json(ROOT/'river-island'/'report.json',report);print(json.dumps(report),flush=True)

def dynamite():
 start=time.time();folder=ROOT/'dynamite';folder.mkdir(exist_ok=True)
 # Storefront-published configuration; ordinary anonymous shopping session.
 # Session credentials stay in memory and are never logged or persisted.
 source=get('https://www.dynamiteclothing.com/us/d/new/dresses/',ROOT/'dynamite-new-dresses.html').decode()
 config=script_json(source,'mobify-data')['__CONFIG__']['app']['commerceAPI']
 parameters=config['parameters'];base='https://www.dynamiteclothing.com';org=parameters['organizationId'];session=requests.Session()
 response=session.post(base+config['slasPath']+'/shopper/auth/v1/organizations/'+org+'/oauth2/token',data={'grant_type':'client_credentials','channel_id':'DynamiteGarageUS','client_id':parameters['clientId']},timeout=30)
 response.raise_for_status();token=response.json()['access_token']
 def api(path,params,file):
  if file.exists():return json.loads(file.read_text())
  response=session.get(base+config['proxyPath']+path,params=params,headers={'Authorization':'Bearer '+token},timeout=30)
  with (ROOT/'requests.jsonl').open('a')as log:log.write(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'url':response.url,'status':response.status_code,'bytes':len(response.content)})+'\n')
  response.raise_for_status();value=response.json();write_json(file,value);time.sleep(.2);return value
 search_path='/search/shopper-search/v1/organizations/'+org+'/product-search'
 params={'siteId':'DynamiteGarageUS','locale':'en-US','refine':'cgid=dyn_new_dresses_jumpsuits','limit':24,'offset':0}
 first=api(search_path,params,folder/'pages'/'0.json');total=first['total'];pages=[first]
 if total>2400:raise RuntimeError('Unexpected collection size; refusing unbounded crawl')
 for offset in range(24,total,24):
  page=api(search_path,{**params,'offset':offset},folder/'pages'/f'{offset}.json')
  if page['offset']!=offset:raise ValueError('Pagination did not advance')
  pages.append(page)
 hits={x['productId']:x for page in pages for x in page.get('hits',[])}
 write_json(folder/'listing.json',{'collection':'Women’s New Dresses','advertisedTotal':total,'uniqueFound':len(hits),'pages':len(pages),'collectionComplete':total==len(hits),'allItems':list(hits.values())})
 print(json.dumps({'stage':'listing','store':'Dynamite','pages':len(pages),'advertisedTotal':total,'uniqueFound':len(hits)}),flush=True)
 ids=list(hits);raw=[]
 for i in range(0,len(ids),24):
  value=api('/product/shopper-products/v1/organizations/'+org+'/products',{'ids':','.join(ids[i:i+24]),'siteId':'DynamiteGarageUS','locale':'en-US','currency':'USD','allImages':'true','expand':'availability,images,prices,variations'},folder/'batches'/f'{i}.json')
  raw.extend(value.get('data',[]))
 products=[];failures=[]
 for product in raw:
  try:
   ident=product['id'];hit=hits[ident]
   if product.get('currency')!='USD':raise ValueError('US currency not verified')
   color_id=product.get('variationValues',{}).get('color')or product.get('c_color')
   attrs={a['id']:a for a in product.get('variationAttributes',[])}
   groups=product.get('imageGroups',[])
   def group_color(g):
    return next((v.get('value')for a in g.get('variationAttributes',[])if a.get('id')=='color'for v in a.get('values',[])),None)
   def color_gallery(code):
    matching=[g for g in groups if group_color(g)==code and g.get('viewType')=='large']
    return unique(image.get('link')for g in matching for image in g.get('images',[]))
   images=color_gallery(color_id)
   sizes=[{'size':v.get('name')or v.get('value'),'code':v.get('value'),'inStock':v.get('orderable')}for v in attrs.get('size',{}).get('values',[])]
   color_variants=[{'color':v.get('name'),'code':v.get('value'),'orderable':v.get('orderable'),'images':color_gallery(v.get('value')),'sizeAvailability':'Not copied from the selected color'}for v in attrs.get('color',{}).get('values',[])]
   description=text(product.get('longDescription')or product.get('pageDescription'))
   url=base+'/us'+hit['c_relativeUrl']
   result={'id':ident,'styleId':product.get('master',{}).get('masterId',ident),'store':'Dynamite','country':'US','department':'women','adult':True,'title':product['name'],'url':url,'categories':['women','New Dresses',product.get('primaryCategoryId','')],'description':description,'materials':{k:text(v)for k,v in product.items()if isinstance(v,str)and any(t in k.lower()for t in ['composition','material','fabriccontent'])},'color':product.get('c_colorName')or next((v.get('name')for v in attrs.get('color',{}).get('values',[])if v.get('value')==color_id),None),'colorCode':color_id,'currency':product['currency'],'price':product.get('price'),'inStock':product.get('inventory',{}).get('orderable'),'purchasable':hit.get('orderable'),'sizes':sizes,'sizeAvailabilitySource':'Selected color variation attributes, as reported by retailer','colorVariants':color_variants,'images':images,'sourceCollection':'https://www.dynamiteclothing.com/us/d/new/dresses/','collectedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
   if not images or not description:raise ValueError('Missing exact-color gallery or description')
   products.append(result);write_json(folder/'normalized'/f'{ident}.json',result)
  except Exception as e:failures.append({'id':product.get('id'),'error':str(e)})
 returned={p['id']for p in raw}
 failures.extend({'id':ident,'error':'Product not returned by detail endpoint'}for ident in ids if ident not in returned)
 write_json(folder/'products.json',products);write_json(folder/'failures.json',failures)
 checked=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
  for product in pool.map(photos_for_product,products):
   checked.append(product)
   if len(checked)%10==0:print(json.dumps({'stage':'photos','store':'Dynamite','done':len(checked),'total':len(products)}),flush=True)
 write_json(folder/'products.json',checked)
 def check_link(product):
  try:
   source=get(product['url'],folder/'products'/(product['id']+'.html')).decode();matched=False
   for raw in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>',source,re.S):
    try:
     value=json.loads(raw)
     if isinstance(value,dict)and value.get('@type')=='Product'and product['id']in [str(value.get('sku')),str(value.get('mpn'))]:matched=True
    except json.JSONDecodeError:pass
   product['productPageCheck']={'httpStatus':200,'matchingProductId':matched}
  except Exception as e:product['productPageCheck']={'matchingProductId':False,'error':str(e)}
  return product
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:checked=list(pool.map(check_link,checked))
 write_json(folder/'products.json',checked)
 report={'store':'Dynamite','collection':'Women’s New Dresses','url':'https://www.dynamiteclothing.com/us/d/new/dresses/','market':'US','advertisedTotal':total,'uniqueFound':len(hits),'styles':len({x['styleId']for x in products}),'pages':len(pages),'collectionComplete':len(hits)==total,'selectedAdultClothing':len(hits),'detailsCollected':len(products),'detailFailures':len(failures),'imageUrls':sum(len(x['images'])for x in checked),'photosDownloaded':sum(c['ok']for x in checked for c in x['photoChecks']),'photoFailures':sum(not c['ok']for x in checked for c in x['photoChecks']),'productsWithAvailableSizes':sum(any(s['inStock']for s in x['sizes'])for x in checked),'productsWithColors':sum(bool(x['color'])for x in checked),'productsWithDescriptions':sum(bool(x['description'])for x in checked),'seconds':round(time.time()-start),'apifySpendUsd':0}
 report['shoppingLinksVerified']=sum(x['productPageCheck']['matchingProductId']for x in checked)
 report['shoppingLinkFailures']=[{'id':x['id'],**x['productPageCheck']}for x in checked if not x['productPageCheck']['matchingProductId']]
 write_json(folder/'report.json',report);print(json.dumps(report),flush=True)

if __name__=='__main__':
 parser=argparse.ArgumentParser(description='Caches one local test snapshot. Use a new --output-dir for a fresh network run.')
 parser.add_argument('--river-island',action='store_true');parser.add_argument('--dynamite',action='store_true');parser.add_argument('--output-dir',default=str(ROOT));args=parser.parse_args()
 ROOT=pathlib.Path(args.output_dir);ROOT.mkdir(parents=True,exist_ok=True)
 if args.river_island:river()
 if args.dynamite:dynamite()
