#!/usr/bin/env python3
"""Build an offline review artifact from the direct collection test results."""
import csv,html,json,pathlib,re,sys
from PIL import Image,ImageOps,ImageDraw,ImageFont
root=pathlib.Path(sys.argv[1]if len(sys.argv)>1 else 'output/direct-collection-test-2026-11-14')
reports=[json.loads((root/s/'report.json').read_text())for s in ['river-island','dynamite']]
all_products=[];preview=[]
for store in ['river-island','dynamite']:
 items=json.loads((root/store/'products.json').read_text())
 for x in items:
  assert re.fullmatch(r'[A-Za-z0-9_-]+',x['id'])
  good=[c for c in x['photoChecks']if c['ok']]
  assert good
  if store=='river-island':good.sort(key=lambda c:0 if c['url'].endswith('_main')else 1)
  images=[c['file']for c in good];thumb=root/'thumbnails'/f'{store}-{x["id"]}.jpg';thumb.parent.mkdir(exist_ok=True)
  with Image.open(root/images[0])as im:
   im=im.convert('RGB');im.thumbnail((480,720));im.save(thumb,quality=84)
  available=any(s.get('inStock')is True for s in x['sizes'])and x.get('inStock')is not False
  materials=x.get('materials')
  if isinstance(materials,list):materials=', '.join(materials)
  elif isinstance(materials,dict):
   values=list(materials.values());materials='; '.join(values)
   if '='in materials:materials=', '.join(f'{float(n):g}% {name.strip().lower()}'for name,n in re.findall(r'([A-Z ]+)\s*=\s*([0-9.]+)',materials))
  colors=list(dict.fromkeys(v.get('color')or v.get('webColour')for v in x.get('colorVariants',[])if v.get('color')or v.get('webColour')))
  preview.append({'key':store+'-'+x['id'],'store':x['store'],'id':x['id'],'title':x['title'],'url':x['url'],'department':x['department'],'price':f"USD ${x['price']:.2f}"if x.get('price')is not None else 'See retailer','color':x['color'],'available':available,'sizes':x['sizes'],'colors':colors,'description':x['description'],'materials':materials or 'Not provided separately','images':images,'thumbnail':str(thumb.relative_to(root)),'collectedAt':x['collectedAt'],'sourceCollection':x['sourceCollection']})
  all_products.append(x)
# Alternate retailers so both collections are visible immediately.
groups=[[x for x in preview if x['store']==name]for name in ['River Island','Dynamite']];interleaved=[]
for i in range(max(map(len,groups))):
 for group in groups:
  if i<len(group):interleaved.append(group[i])
preview=interleaved
(root/'products.json').write_text(json.dumps(all_products,indent=2))
with (root/'products.csv').open('w',newline='')as f:
 fields=['store','id','title','department','country','currency','price','color','url','description','available_sizes','photo_count'];writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader()
 for x in all_products:writer.writerow({**{k:x.get(k)for k in fields if k not in ['available_sizes','photo_count']},'available_sizes':', '.join(s['size']for s in x['sizes']if s.get('inStock')),'photo_count':sum(c['ok']for c in x['photoChecks'])})
listing=json.loads((root/'river-island/listing.json').read_text())
with (root/'excluded-items.csv').open('w',newline='')as f:
 writer=csv.writer(f);writer.writerow(['store','id','title','categories','url'])
 for x in listing['excluded']:writer.writerow(['River Island',x['id'],x['title'],' / '.join(x['categories']),x['url']])
summary={'market':'US','scope':'One complete selected collection per retailer, not either retailer’s entire catalog.','collections':reports,'clothingEntries':len(all_products),'entriesWithAvailableSize':sum(x['available']for x in preview),'photoUrls':sum(r['imageUrls']for r in reports),'photosDownloaded':sum(r['photosDownloaded']for r in reports),'photoFailures':sum(r['photoFailures']for r in reports),'apifySpendUsd':0,'publishedToApp':False}
(root/'report.json').write_text(json.dumps(summary,indent=2))
report='''# Direct collection test — 14 November 2026

Public retailer pages and ordinary anonymous catalog access were used. No Apify calls, retailer accounts, paid proxies, AI enrichment or app publishing.

| Collection | Listing entries | Clothing details | Photos saved | Available-size entries |
|---|---:|---:|---:|---:|
'''
for r in reports:report+=f"| {r['store']} — {r['collection']} | {r['uniqueFound']}/{r['advertisedTotal']} | {r['detailsCollected']} | {r['photosDownloaded']}/{r['imageUrls']} | {r['productsWithAvailableSizes']} |\n"
report+='''
Both selected collections were fully paginated: River Island 5 pages; Dynamite 3 pages. River Island’s 181 entries included 21 excluded accessories, footwear, underwear and sleepwear; the other 160 clothing entries all returned details. Dynamite’s 50 entries are color-specific offers across 36 styles, not 50 distinct designs.

All 210 clothing entries have source descriptions, colors, size options and USD prices. River Island provided quantities by size. Dynamite provided orderability by size for the selected color. Alternate colors are preserved separately; their inventory is not copied from the displayed color.

All 160 River Island shopping pages were fetched and matched to their product IDs. All 50 Dynamite shopping pages were also fetched and matched to exact product IDs. Prices and stock are snapshots, not checkout guarantees.

944 of 946 River Island photos downloaded and decoded; two alt8 photos for products 373955 and 373951 returned HTTP 404. Both products retain other working photos. All 403 selected-color Dynamite photos downloaded and decoded. Every clothing entry has a working cover image. Four River Island items have no available sizes and are flagged in the preview.

## Files

- `index.html`: local review page with store/search/availability filters, product galleries and source details.
- `products.json`: complete normalized clothing records, galleries, variants and photo checks.
- `products.csv`: spreadsheet-friendly export.
- `excluded-items.csv`: River Island entries excluded from the clothing sample.
- `report.json`: machine-readable coverage and validation results.
- Retailer folders: source listing pages, product data, per-store reports and downloaded photos.
- `requests.jsonl`: network request evidence without authorization headers or guest session tokens.

## Practical limits

This is one successful US collection pass. Canada-specific offers, repeated fresh collection over time, long-term blocking behavior, scheduling and production integration remain untested. Data is not published to Discover.

## Reproduce

`python3 scripts/collect-direct-collections.py --river-island --dynamite --output-dir output/direct-test-NEW-TIMESTAMP`

Use a NEW output directory for a fresh network test. An existing directory resumes/replays cached snapshot responses rather than revalidating current prices and inventory. Only public storefront config is read. Dynamite’s ordinary anonymous shopping session stays in memory; no sign-in, private customer data or saved credentials are used.

`python3 scripts/build-direct-collection-review.py output/direct-test-NEW-TIMESTAMP`
'''
(root/'REPORT.md').write_text(report)
data=json.dumps(preview,ensure_ascii=False).replace('<','\\u003c')
page='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Glook — The Collection Test</title><style>
:root{--paper:#f6f4ef;--ink:#25231f;--quiet:#777268;--line:#d9d5ca;--accent:#a64c2f}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font-family:'Avenir Next',Avenir,sans-serif}header,main,footer{max-width:1500px;margin:auto;padding:28px 36px}.mast{display:flex;justify-content:space-between;border-bottom:1px solid var(--ink);padding-bottom:18px;font-size:11px;letter-spacing:.12em;text-transform:uppercase}.logo{font-size:22px;font-weight:750}.intro{display:flex;justify-content:space-between;align-items:end;gap:32px;padding:40px 0 24px}h1{font:400 clamp(44px,6.5vw,84px)/1.04 Didot,'Bodoni 72',Georgia,serif;letter-spacing:-.04em;margin:0}.intro p{max-width:360px;color:var(--quiet);font-size:13px;line-height:1.7;margin:0}.stats{display:flex;gap:36px;padding:20px 0;border-top:1px solid var(--line)}.stats strong{font-family:Georgia,serif;font-size:27px;font-weight:400}.stats span{display:block;font-size:11px;color:var(--quiet);margin-top:4px}.controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:20px}button,input,select{font:inherit}button{cursor:pointer;border:1px solid var(--line);border-radius:24px;padding:9px 18px;background:transparent;color:var(--ink);font-size:12px}button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:white}button:focus-visible,a:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px}input[type=search]{background:transparent;border:0;border-bottom:1px solid var(--line);padding:9px 4px;font-size:13px;min-width:210px;margin-left:auto}label{font-size:11px;color:var(--quiet);display:flex;align-items:center;gap:5px}.results{display:flex;justify-content:space-between;font-size:11px;color:var(--quiet);padding-top:15px}.results a,footer a{color:var(--ink)}main{padding-top:0}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:36px 18px}.card{position:relative}.cover{border:0;border-radius:0;padding:0;display:block;width:100%;aspect-ratio:3/4;background:#eeece6;overflow:hidden;position:relative}.cover img{width:100%;height:100%;object-fit:contain}.photo-count,.stock-label{position:absolute;right:10px;bottom:10px;padding:5px 8px;background:#ffffffe8;color:var(--ink);font-size:10px;letter-spacing:.03em}.stock-label{left:10px;right:auto;top:10px;bottom:auto}.meta{padding-top:14px}.brand{font-size:10px;color:var(--accent);letter-spacing:.12em;text-transform:uppercase;font-weight:650}h2{font:400 20px/1.25 Georgia,serif;margin:7px 0 8px}.price{font-size:12px;margin:0 0 4px}.color{font-size:11px;color:var(--quiet)}.more{display:block;margin:38px auto 10px;min-width:180px}footer{border-top:1px solid var(--line);margin-top:24px;font-size:12px;line-height:1.7;color:var(--quiet)}.empty{padding:60px;text-align:center;color:var(--quiet)}dialog{border:0;background:var(--paper);padding:0;width:min(1040px,94vw);max-height:92vh;color:var(--ink)}dialog::backdrop{background:#0009}.detail{display:grid;grid-template-columns:1.1fr 1fr}.gallery{background:#ebe8e1;position:relative;min-height:500px}.gallery img{width:100%;height:100%;max-height:85vh;object-fit:contain;display:block}.gallery-controls{position:absolute;bottom:15px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;background:#fffffff0;border-radius:28px;padding:3px}.gallery-controls button{border:0;font-size:22px;padding:3px 15px}.gallery-controls span{min-width:42px;text-align:center;font-size:11px}.detail-copy{padding:45px 28px 28px;overflow:auto;max-height:90vh}.close{position:absolute;right:12px;top:10px;z-index:3;background:#fffffff0;border:0;font-size:22px;padding:3px 12px}.detail-copy h2{font-size:30px;margin-top:10px}.detail-copy p{font-size:13px;line-height:1.7}.shop{display:block;margin:24px 0;color:white;background:var(--ink);padding:13px;text-align:center;text-decoration:none;font-size:13px}.chips{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0 18px}.chips span{padding:6px 10px;border:1px solid var(--line);border-radius:16px;font-size:11px}.chips .unavailable{text-decoration:line-through;opacity:.45}details{border-top:1px solid var(--line);padding:13px 0;font-size:12px;line-height:1.7}summary{cursor:pointer;font-size:13px}.subtle{color:var(--quiet);font-size:11px!important}.status{font-size:10px;color:var(--accent);letter-spacing:.08em;text-transform:uppercase}.source-link{color:var(--ink)}@media(max-width:1000px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px){header,main,footer{padding-left:17px;padding-right:17px}.mast{font-size:9px}.intro{display:block;padding:30px 0 24px}.intro p{margin-top:18px}.stats{gap:25px}.stats strong{font-size:24px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 12px}.controls{gap:7px}.controls button{padding:8px 12px}.controls input[type=search]{margin-left:0;flex:1;min-width:130px}h2{font-size:17px}.detail{grid-template-columns:1fr}.gallery{min-height:0}.gallery img{height:55vh}.detail-copy{padding:26px 20px;max-height:none}dialog{width:96vw;max-height:95vh}.results{gap:15px;line-height:1.6}.results a{white-space:nowrap}.stats span{font-size:10px}}@media(prefers-reduced-motion:no-preference){.cover img{transition:transform .25s}.cover:hover img{transform:scale(1.025)}}
</style><header><div class="mast"><span class="logo">Glook</span><span>Direct collection test / US / 14 Nov 2026</span></div><div class="intro"><h1>The collection test.</h1><p>Two complete collections, collected directly.<br>River Island for men. Dynamite New Dresses for women. Source details and downloaded galleries, ready to review locally.</p></div><div class="stats"><div><strong>210</strong><span>clothing entries collected</span></div><div><strong>1,347</strong><span>photos downloaded</span></div><div><strong>$0</strong><span>Apify spend</span></div></div><div class="controls"><button data-store="All" aria-pressed="true">All pieces</button><button data-store="River Island" aria-pressed="false">River Island</button><button data-store="Dynamite" aria-pressed="false">Dynamite</button><input id="search" type="search" placeholder="Search pieces or colors" aria-label="Search pieces or colors"><label><input id="available" type="checkbox" checked>Available sizes only</label></div><div class="results"><span id="count" aria-live="polite"></span><span><a href="REPORT.md">Read findings</a> · <a href="products.csv" download>CSV</a> · <a href="products.json" download>JSON</a></span></div></header><main><div id="grid" class="grid"></div><button id="more" class="more">Show more pieces</button></main><footer>Both selected collections were fully paginated. River Island: 181 listing entries, with 21 accessories, footwear, underwear and sleepwear entries excluded. Dynamite: 50 color-specific entries across 36 styles. Four River Island pieces have no available sizes and are hidden by the default filter. Two missing River Island photo URLs were skipped; both products have other working photos. Prices and stock reflect the collection snapshot. This is a local test; repeat-run reliability and Canadian offers remain to be tested.</footer><dialog id="modal"><button class="close" id="close" aria-label="Close product">×</button><div class="detail"><div class="gallery"><img id="photo" alt=""><div class="gallery-controls"><button id="prev" aria-label="Previous product photo">‹</button><span id="position" aria-live="polite"></span><button id="next" aria-label="Next product photo">›</button></div></div><div class="detail-copy" id="copy"></div></div></dialog><script id="data" type="application/json">'''+data+'''</script><script>
const products=JSON.parse(document.getElementById('data').textContent);let store='All',limit=24,current=null,photoIndex=0;const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function filtered(){const query=document.getElementById('search').value.toLowerCase().trim();return products.filter(p=>(store==='All'||p.store===store)&&(!document.getElementById('available').checked||p.available)&&(!query||(p.title+' '+p.color+' '+p.store).toLowerCase().includes(query)));}
function render(){const found=filtered(),shown=found.slice(0,limit);document.getElementById('count').textContent=shown.length+' shown / '+found.length+' matching pieces';document.getElementById('more').hidden=shown.length>=found.length;document.getElementById('grid').innerHTML=shown.map(p=>`<article class="card"><button class="cover" data-open="${esc(p.key)}" aria-label="View ${esc(p.title)}"><img src="${esc(p.thumbnail)}" alt="${esc(p.title)}" loading="lazy"><span class="photo-count">${p.images.length} photos</span>${p.available?'':'<span class="stock-label">No available sizes</span>'}</button><div class="meta"><div class="brand">${esc(p.store)}</div><h2>${esc(p.title)}</h2><p class="price">${esc(p.price)}</p><span class="color">${esc(p.color)}</span></div></article>`).join('')||'<div class="empty">No pieces match these filters.</div>';document.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>openProduct(button.dataset.open)));}
function showPhoto(){document.getElementById('photo').src=current.images[photoIndex];document.getElementById('photo').alt=current.title+' — photo '+(photoIndex+1);document.getElementById('position').textContent=(photoIndex+1)+' / '+current.images.length;}
function openProduct(key){current=products.find(p=>p.key===key);photoIndex=0;showPhoto();document.getElementById('copy').innerHTML=`<div class="brand">${esc(current.store)} / ${esc(current.department)}</div><h2>${esc(current.title)}</h2><p>${esc(current.price)} · ${esc(current.color)}</p><div class="status">${current.available?'Available sizes reported':'No available sizes reported'}</div><div class="chips">${current.sizes.map(s=>`<span class="${s.inStock?'':'unavailable'}">${esc(s.size)}</span>`).join('')}</div><p class="subtle">Sizes are for the pictured color. Crossed-out sizes were reported unavailable.</p><a class="shop" href="${esc(current.url)}" target="_blank" rel="noopener noreferrer">Open exact shopping page ↗</a><details open><summary>Description</summary><p>${esc(current.description)}</p></details><details><summary>Materials</summary><p>${esc(current.materials)}</p></details><details><summary>Other colors reported</summary><div class="chips">${current.colors.map(c=>`<span>${esc(c)}</span>`).join('')||'<span>Not provided</span>'}</div><p class="subtle">This gallery and these sizes belong to ${esc(current.color)}. Other colors’ stock is separate.</p></details><details><summary>Source &amp; collection</summary><p><a class="source-link" href="${esc(current.sourceCollection)}" target="_blank" rel="noopener noreferrer">Retailer collection ↗</a></p><p class="subtle">Captured ${esc(current.collectedAt)}. Stock and prices can change at the retailer.</p></details>`;document.getElementById('modal').showModal();}
document.querySelectorAll('[data-store]').forEach(b=>b.addEventListener('click',()=>{store=b.dataset.store;limit=24;document.querySelectorAll('[data-store]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render();}));document.getElementById('search').addEventListener('input',()=>{limit=24;render();});document.getElementById('available').addEventListener('change',()=>{limit=24;render();});document.getElementById('more').addEventListener('click',()=>{limit+=24;render();});document.getElementById('close').addEventListener('click',()=>document.getElementById('modal').close());function step(n){if(!current)return;photoIndex=(photoIndex+n+current.images.length)%current.images.length;showPhoto();}document.getElementById('prev').addEventListener('click',()=>step(-1));document.getElementById('next').addEventListener('click',()=>step(1));document.addEventListener('keydown',e=>{if(document.getElementById('modal').open){if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1);}});render();
</script></html>'''
(root/'index.html').write_text(page)
# Static image overview of the first twelve available pieces per retailer.
selected=[]
for store in ['River Island','Dynamite']:selected.extend([x for x in preview if x['store']==store and x['available']][:12])
canvas=Image.new('RGB',(1600,1250),'#f6f4ef');draw=ImageDraw.Draw(canvas)
try:font=ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc',13);heading=ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia.ttf',35)
except:font=heading=ImageFont.load_default()
draw.text((24,14),'GLOOK / TWO COMPLETE COLLECTIONS',font=heading,fill='#25231f')
for i,x in enumerate(selected):
 left=(i%8)*200+12;top=80+(i//8)*385
 with Image.open(root/x['images'][0])as im:im=ImageOps.contain(im.convert('RGB'),(176,310));canvas.paste(im,(left+(176-im.width)//2,top))
 draw.text((left,top+318),x['store'],font=font,fill='#a64c2f')
 import textwrap
 for j,line in enumerate(textwrap.wrap(x['title'],24)[:2]):draw.text((left,top+340+j*16),line,font=font,fill='#25231f')
canvas.save(root/'collection-overview.jpg',quality=93)
print(json.dumps({'products':len(all_products),'available':sum(x['available']for x in preview),'photos':summary['photosDownloaded'],'preview':str(root/'index.html')}))
