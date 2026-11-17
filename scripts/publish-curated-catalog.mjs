// Server-side only. Prepare and verify first; --publish switches the live pointer last.
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import {createClient} from '@supabase/supabase-js';
import {splitBrowseIndex} from './catalog-browse-parts.mjs';
import {deduplicateCatalogOffers} from './catalog-product-offers.mjs';
dotenv.config({quiet:true});
const outputArg=process.argv.indexOf('--output-dir');
if(outputArg>=0 && (!process.argv[outputArg+1] || process.argv[outputArg+1].startsWith('--')))throw Error('--output-dir requires a directory');
const dir=path.resolve(outputArg>=0?process.argv[outputArg+1]:'output/for-you-release-2026-11-15');
const base=process.env.EXPO_PUBLIC_SUPABASE_URL+'/storage/v1/object/public/discover-catalog/';
const read=async p=>JSON.parse(await fs.readFile(path.join(dir,p),'utf8'));
const write=async(p,v)=>fs.writeFile(path.join(dir,p),JSON.stringify(v,null,2));
const get=async p=>{const r=await fetch(base+p+(p.endsWith('manifest.json')?'?read='+Date.now():''),{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(`Catalog read HTTP ${r.status}`);return r.json();};
const cats=['tops','shirts','hoodies','trousers','jeans','jackets','coats','outerwear','dresses','skirts','jumpsuits','sets','footwear','accessories','trending'];
const matches=(p,cat)=>cat==='footwear'||cat==='accessories'?p.catalog.kind===cat:cat==='trending'?p.catalog.kind==='clothing'&&p.catalog.trendSignals?.length>0:p.catalog.kind==='clothing'&&(p.catalog.category===cat||({shirts:/\b(shirts?|blouses?|button[- ]up)\b/i,hoodies:/\b(hoodies?|sweatshirts?)\b/i,jackets:/\b(jackets?|blazers?)\b/i,coats:/\b(coats?|parkas?)\b/i}[cat]?.test(p.title)));
function validate(p){
 if(!p.id?.startsWith('apify_')||!p.catalog?.adult||!['US','CA'].includes(p.catalog.country)||!['men','women'].includes(p.catalog.department))throw Error('Invalid product identity');
 if(!p.title||!p.brand||!/^https:\/\//.test(p.image)||!/^https:\/\//.test(p.url)||!p.enrichedData?.images?.length)throw Error('Missing shopping facts');
 const quality=p.catalog.heroImageQuality;if(quality && (Math.min(quality.width||0,quality.height||0)<500 || Math.max(quality.width||0,quality.height||0)<600))throw Error('Source photo is too small for a product view');
 for(const url of p.enrichedData.images){const image=new URL(url);if(image.hostname==='cdn.shopify.com' && ((Number(image.searchParams.get('width'))>0&&Number(image.searchParams.get('width'))<500)||(Number(image.searchParams.get('height'))>0&&Number(image.searchParams.get('height'))<600)))throw Error('Thumbnail cannot be a product-gallery view');}
 if(p.catalog.currency!==(p.catalog.country==='US'?'USD':'CAD'))throw Error('Wrong market currency');
 if(!Number.isFinite(Number(p.price))||Number(p.price)<=0)throw Error('Invalid source price');
 if(/\b(kids?|toddlers?|babies|baby|children|boys?|girls?)\b/i.test(p.title+' '+new URL(p.url).pathname))throw Error('Child product');
}
if(process.argv.includes('--prepare')){
 const items=await read('products.json');
 const old=await get('new-arrivals/manifest.json');await write('previous-manifest.json',old);
 // Keep the already-published H&M records. Other previous retailers were excluded
 // by the user; their data remains in the prior immutable snapshot for rollback.
 const legacy=new Map();
 let localPrevious;
 try{const prior=await read('manifest.json');if(prior.snapshot===old.snapshot)localPrevious=await read('prepared-products.json');}catch{}
 const preserve=(p)=>{if(p.catalog?.retailer==='hm'||p.brand==='H&M'){
   p.price=String(p.priceNumeric ?? String(p.price).replace(/[^\d.]/g,''));
   p.catalog.kind='clothing';
   const t=p.title.toLowerCase();p.catalog.category=/dress/.test(t)?'dresses':/jacket|coat|blazer/.test(t)?'outerwear':/jean/.test(t)?'jeans':/trouser|pants|shorts/.test(t)?'trousers':'tops';
   legacy.set(p.id,p);
 }};
 if(localPrevious)localPrevious.forEach(preserve);
 else for(const key of ['US:all','CA:all'])for(let page=1;page<=(old.streams[key]?.pages||0);page++){
  const data=await get(`new-arrivals/${old.snapshot}/${key.replaceAll(':','-')}/${page}.json`);
  (data.items||[]).forEach(preserve);
 }
 // Interleave validated sources per retailer, then category, for each stream.
 const all=[...legacy.values(),...items];
 for(const p of all){if(p.catalog.kind==='footwear' && /\b(?:t[- ]?shirts?|tees?|sweaters?|blouses?)\b/i.test(p.title)){p.catalog.kind='clothing';p.catalog.category='tops';}if(/\bdress[- ]shirts?\b/i.test(p.title))p.catalog.category='tops';else if(/\bdress[- ](?:pants|trousers?)\b/i.test(p.title))p.catalog.category='trousers';}const unique=deduplicateCatalogOffers(all);unique.forEach(validate);
 const snapshot=new Date().toISOString().replace(/\D/g,'');const streams={},pages={};
 const ordered=(arr)=>{const groups=new Map();for(const p of arr){const k=p.catalog.retailer;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);}const result=[];while([...groups.values()].some(a=>a.length))for(const group of groups.values())if(group.length)result.push(group.shift());return result;};
 for(const country of ['US','CA'])for(const department of ['men','women','all'])for(const category of [null,...cats]){
  const subset=ordered(unique.filter(p=>p.catalog.country===country&&(department==='all'||p.catalog.department===department)&&(category?matches(p,category):p.catalog.kind==='clothing')));
  const key=`${country}:${department}${category?':'+category:''}`;
  streams[key]={count:subset.length,pages:Math.ceil(subset.length/20)};
  for(let i=0;i<subset.length;i+=20)pages[`new-arrivals/${snapshot}/${key.replaceAll(':','-')}/${i/20+1}.json`]={version:1,items:subset.slice(i,i+20)};
 }
 if(!streams['US:men'].count||!streams['US:women'].count||!streams['CA:all'].count)throw Error('Missing existing country or department');
 // Small, complete browsing index: full galleries/descriptions hydrate from a
 // verified immutable page only when a product is opened or saved.
 const detailPages=new Map();
 for(const [file,data] of Object.entries(pages))if(/\/(?:US|CA)-all(?:-(?:footwear|accessories))?\//.test(file))for(const p of data.items)if(!detailPages.has(p.id))detailPages.set(p.id,file);
 const styleTerms={Relaxed:/\b(oversized|relaxed|slouchy|loose|baggy)\b/i,Fitted:/\b(fitted|bodycon|slim|corset|sculpt|sculpted)\b/i,Tailored:/\b(tailored|blazer|pleated|suit|structured)\b/i,Denim:/\b(denim|jeans?)\b/i,Knit:/\b(knit|knitted|ribbed|crochet|cardigan)\b/i,'Satin & silk':/\b(satin|silk)\b/i,Leather:/\b(leather|suede)\b/i,Graphic:/\b(graphic|printed|print|logo|embroidered)\b/i,Occasion:/\b(sequin|satin|velvet|corset|embellished|gown)\b/i,Sport:/\b(sport|athletic|training|running|track|gym|performance)\b/i};
 const index=unique.map(p=>{
   const detailPage=detailPages.get(p.id);if(!detailPage)throw Error('Product missing hydration page');
   const styleTags=Object.entries(styleTerms).filter(([,regex])=>regex.test(p.title+' '+(p.description||'').slice(0,1500))).map(([tag])=>tag);
   return {id:p.id,title:p.title,brand:p.brand,price:p.price,priceNumeric:Number(p.price),currency:p.currency,image:p.image,url:p.url,source:p.source,enriched:true,enrichedData:{images:[p.image]},catalog:{...p.catalog,styleTags,detailPage}};
 });
 const indexFile=`new-arrivals/${snapshot}/browse.json`,parts=[];
 for(const items of splitBrowseIndex(index)){const file=`new-arrivals/${snapshot}/browse-${parts.length+1}.json`;parts.push(file);pages[file]={version:1,items};}
 pages[indexFile]={version:1,count:index.length,parts};
 const manifest={version:1,snapshot,collectedAt:new Date().toISOString(),streams,browseIndex:{file:indexFile,count:index.length}};
 await write('prepared-products.json',unique);await write('manifest.json',manifest);await write('pages.json',pages);
 await write('publication-report.json',{state:'prepared',snapshot,products:unique.length,pages:Object.keys(pages).length,byRetailer:Object.fromEntries([...new Set(unique.map(p=>p.brand))].map(b=>[b,unique.filter(p=>p.brand===b).length])),streams,published:false});
 console.log(JSON.stringify({state:'prepared',products:unique.length,pages:Object.keys(pages).length,snapshot}));
}
if(process.argv.includes('--publish')){
 const manifest=await read('manifest.json'),pages=await read('pages.json'),products=await read('prepared-products.json');products.forEach(validate);
 if(products.length<300)throw Error('Refusing unexpectedly small release');
 const current=await get('new-arrivals/manifest.json'),expected=await read('previous-manifest.json');
 if(current.snapshot!==expected.snapshot)throw Error('Live catalog changed since preparation; rebuild before publishing');
 const client=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 const bucket=client.storage.from('discover-catalog');
 const entries=Object.entries(pages);let next=0,uploaded=0;
 async function worker(){while(next<entries.length){
  const [file,data]=entries[next++],body=JSON.stringify(data);
  if(Buffer.byteLength(body)>1000000)throw Error('Prepared catalog file must be split further: '+file);
  if(process.argv.includes('--resume')){
   const response=await fetch(base+file,{signal:AbortSignal.timeout(30000)});
   if(response.ok){if(JSON.stringify(await response.json())!==body)throw Error('Immutable upload differs: '+file);continue;}
   if(response.status!==404){let missing=false;try{const detail=await response.json();missing=String(detail.statusCode)==='404'||detail.error==='not_found';}catch{}if(!missing)throw Error('Resume read HTTP '+response.status);}
  }
  const {error}=await bucket.upload(file,body,{contentType:'application/json',cacheControl:'31536000',upsert:false});if(error)throw Error('Page upload: '+error.message);
  if(++uploaded%100===0)console.log(JSON.stringify({uploaded,total:entries.length}));
 }}
 await Promise.all(Array.from({length:4},worker));
 // Verify every nonempty stream before changing the manifest pointer.
 for(const [stream,info]of Object.entries(manifest.streams))if(info.count){const data=await get(`new-arrivals/${manifest.snapshot}/${stream.replaceAll(':','-')}/1.json`);if(!data.items.length)throw Error('Uploaded stream empty');data.items.forEach(validate);}
 const index=await get(manifest.browseIndex.file);let indexed=index.items;
 if(index.parts){indexed=[];for(const file of index.parts){const part=await get(file);if(part.version!==1||!Array.isArray(part.items)||part.items.length>500)throw Error('Invalid index part');indexed.push(...part.items);}}
 if(indexed.length!==products.length)throw Error('Uploaded browse index incomplete');indexed.forEach(validate);
 const {error}=await bucket.upload('new-arrivals/manifest.json',JSON.stringify(manifest),{contentType:'application/json',cacheControl:'60',upsert:true});if(error)throw Error('Manifest upload: '+error.message);
 const response=await fetch(base+'new-arrivals/manifest.json?verify='+Date.now());const live=await response.json();if(live.snapshot!==manifest.snapshot)throw Error('Published manifest verification failed');
 const report=await read('publication-report.json');report.state='published';report.published=true;report.publishedAt=new Date().toISOString();await write('publication-report.json',report);
 console.log(JSON.stringify({published:true,snapshot:manifest.snapshot,products:products.length,streams:manifest.streams}));
}
