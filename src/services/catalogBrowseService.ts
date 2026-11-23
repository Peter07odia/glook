import { withProductPhotos } from '../lib/productImages';
import * as FileSystem from 'expo-file-system/legacy';
import { getCatalogJson, getCatalogManifest, isValidCatalogProduct } from './newArrivalsService';
import type { SearchResult } from './search/GoogleSearchService';
let memory: { file: string; items: SearchResult[] } | null = null;
let flight: Promise<SearchResult[]> | null = null;
let flightForced = false;
function sourceBrand(p: SearchResult): SearchResult {
 // A retailer can carry another brand. Preserve explicitly named Steve Madden
 // footwear sold by Fashion Nova as that brand, including older snapshots.
 return withProductPhotos(p.catalog?.retailer==='fashionnova' && /^Steve\s+Madden\b/i.test(p.title) ? {...p,brand:'Steve Madden'} : p);
}
const detailPages = new Map<string,Promise<SearchResult[]>>();
const detailPath = /^new-arrivals\/(\d{14,20})\/[A-Za-z-]+\/\d+\.json$/;
const mixedZaraSnapshot = '20261117064515255';
function isMixedZaraGallery(item: SearchResult) {
 return item.catalog?.retailer === 'zara' && detailPath.exec(item.catalog.detailPage || '')?.[1] === mixedZaraSnapshot;
}

function latestDetailItem(item: SearchResult): SearchResult {
 const snapshot = detailPath.exec(item.catalog?.detailPage || '')?.[1];
 if(!snapshot || !memory || memory.file.startsWith(`new-arrivals/${snapshot}/`))return item;
 const latest = memory.items.find(candidate => candidate.id === item.id
   && candidate.catalog?.country === item.catalog?.country
   && candidate.catalog?.department === item.catalog?.department);
 const latestSnapshot = detailPath.exec(latest?.catalog?.detailPage || '')?.[1];
 return latest && latestSnapshot && latestSnapshot > snapshot ? latest : item;
}
const readyListeners = new Set<(items: SearchResult[]) => void>();
const cacheFile = FileSystem.cacheDirectory ? FileSystem.cacheDirectory+'discover-browse-v1.json' : null;
// The saved catalog is ~12 MB. Reading, checking or saving it in one piece
// blocks the JS thread long enough to freeze taps (tab switches). v2 stores it
// in small pieces and every step yields to the UI between pieces.
const cacheDir = FileSystem.cacheDirectory ? FileSystem.cacheDirectory+'discover-browse-v2/' : null;
const STEP = 400;
const SAVE_CHUNK = 500;
export const yieldToUI = () => new Promise<void>(resolve => setTimeout(resolve, 0));
async function productsInSteps(raw: unknown[]): Promise<SearchResult[]> {
 const out: SearchResult[] = [];
 for(let i=0;i<raw.length;i+=STEP){ out.push(...products(raw.slice(i,i+STEP))); if(i+STEP<raw.length)await yieldToUI(); }
 return out;
}
const snapshotOf = (file: string) => file.split('/')[1];
async function restoreChunked(): Promise<boolean> {
 if(!cacheDir)return false;
 try {
  const index=JSON.parse(await FileSystem.readAsStringAsync(cacheDir+'index.json'));
  if(index?.version!==2||!validFile(index.file)||!Number.isInteger(index.chunks)||index.chunks<1||index.chunks>80||!Number.isInteger(index.count)||index.count>30000)return false;
  const dir=`${cacheDir}${snapshotOf(index.file)}/`;
  const items: SearchResult[]=[];
  let raw=0;
  for(let i=0;i<index.chunks;i++){
   const chunk=JSON.parse(await FileSystem.readAsStringAsync(`${dir}${i}.json`));
   if(!Array.isArray(chunk)||chunk.length>SAVE_CHUNK)return false;
   raw+=chunk.length;
   items.push(...await productsInSteps(chunk));
   await yieldToUI();
  }
  if(raw!==index.count)return false;
  if(!memory)memory={file:index.file,items};
  return true;
 } catch { return false; }
}
async function saveChunked(file: string, raw: unknown[]): Promise<void> {
 if(!cacheDir)return;
 try {
  const dir=`${cacheDir}${snapshotOf(file)}/`;
  await FileSystem.makeDirectoryAsync(dir,{intermediates:true}).catch(()=>{});
  let chunks=0;
  for(let i=0;i<raw.length;i+=SAVE_CHUNK,chunks++){
   await FileSystem.writeAsStringAsync(`${dir}${chunks}.json`,JSON.stringify(raw.slice(i,i+SAVE_CHUNK)));
   await yieldToUI();
  }
  // The pointer is written last, so a half-written snapshot is never read.
  await FileSystem.writeAsStringAsync(cacheDir+'index.json',JSON.stringify({version:2,file,count:raw.length,chunks}));
  const entries=await FileSystem.readDirectoryAsync(cacheDir).catch(()=>[] as string[]);
  for(const entry of entries)if(entry!=='index.json'&&entry!==snapshotOf(file))await FileSystem.deleteAsync(cacheDir+entry,{idempotent:true}).catch(()=>{});
  if(cacheFile)await FileSystem.deleteAsync(cacheFile,{idempotent:true}).catch(()=>{});
 } catch { /* The cache is an optimisation; the network copy still works. */ }
}
const validFile = (file: unknown): file is string => typeof file === 'string' && /^new-arrivals\/\d{14,20}\/browse\.json$/.test(file);
const products = (items: unknown[]): SearchResult[] => items.filter((p:any)=>['US','CA'].includes(p?.catalog?.country)&&isValidCatalogProduct(p,p.catalog.country,'all')).map(p=>sourceBrand(p as SearchResult));
const notifyReady = (items: SearchResult[]) => { for (const listener of readyListeners) listener(items); };
// Web products people opened, promoted nightly (web-catalog-nightly). A
// separate small file, so scraper releases and their disk cache stay as-is
// and a missing or damaged file simply leaves the catalog unchanged.
export const WEB_PICKS_FILE = 'web-picks/index.json';
const WEB_PICKS_TTL_MS = 6 * 60 * 60 * 1000;
let webPicks: { at: number; items: SearchResult[] } | null = null;
export async function loadWebPicks(): Promise<SearchResult[]> {
 if(webPicks && Date.now()-webPicks.at<WEB_PICKS_TTL_MS)return webPicks.items;
 try {
  const data=await getCatalogJson(WEB_PICKS_FILE);
  if(data?.version!==1||!Array.isArray(data.items)||data.items.length>5000)throw new Error('Invalid web picks');
  const items=products(data.items.filter((p:any)=>typeof p?.id==='string'&&p.id.startsWith('apify_web_')));
  webPicks={at:Date.now(),items};
  return items;
 } catch { return webPicks?.items ?? []; }
}
export async function withWebPicks(items: SearchResult[]): Promise<SearchResult[]> {
 const web=await loadWebPicks();
 if(!web.length)return items;
 const ids=new Set(items.map(item=>item.id));
 return [...items,...web.filter(item=>!ids.has(item.id))];
}
/** Test hook: forget the in-memory web picks. */
export const resetWebPicks = () => { webPicks = null; };
async function restoreIndex() {
 if(memory)return;
 if(await restoreChunked())return;
 if(!cacheFile)return;
 try {
  // One-time migration from the single-file cache of earlier builds.
  const saved=JSON.parse(await FileSystem.readAsStringAsync(cacheFile));
  if(validFile(saved.file)&&saved.data?.version===1&&Array.isArray(saved.data.items)&&saved.data.items.length<=30000){
   const items=await productsInSteps(saved.data.items);
   if(!memory){memory={file:saved.file,items};void saveChunked(saved.file,saved.data.items);}
  }
 } catch { /* A missing or damaged disk cache falls back to the network. */ }
}
export const catalogBrowseService = {
 /** Start loading the catalog at app launch so Discover opens with items already in memory.
  * Shares the same in-flight request a screen would make, so nothing is downloaded twice. */
 prefetch(): void {
  void catalogBrowseService.loadCompleteIndex().catch(() => undefined);
 },
 async loadIndex(force = false, onReady?: (items: SearchResult[]) => void): Promise<SearchResult[]> {
  if(onReady)readyListeners.add(onReady);
  if(memory?.items.length)onReady?.(memory.items);
  try { return await catalogBrowseService.loadCompleteIndex(force); }
  finally { if(onReady)readyListeners.delete(onReady); }
 },
 async loadCompleteIndex(force = false): Promise<SearchResult[]> {
  if(flight){
   // A pull-to-refresh must still check the manifest after an ordinary cached
   // load completes. Concurrent forced refreshes share that subsequent request.
   if(force && !flightForced)return flight.catch(()=>undefined).then(()=>catalogBrowseService.loadCompleteIndex(true));
   return flight;
  }
  flightForced=force;
  flight=(async()=>{
   // Restore the last complete, validated index before waiting for any network.
   // A newer snapshot replaces it only after its entire download validates.
   await restoreIndex();
   const hadCache=Boolean(memory?.items.length);
   if(hadCache)notifyReady(memory!.items);
   const m=await getCatalogManifest(force), file=m.browseIndex?.file;
   if(!validFile(file) || !file.startsWith(`new-arrivals/${m.snapshot}/`))throw new Error('The latest collection is being prepared. Please try again shortly.');
   if(memory?.file===file)return memory.items;
   let data:any;
   if(!data){
    data=await getCatalogJson(file);
    if(data?.version===1 && Array.isArray(data.parts)){
     const parts=data.parts;
     if(parts.length>60 || !Number.isInteger(data.count) || data.count<1 || data.count>30000 || parts.some((part:unknown)=>typeof part!=='string'||!part.startsWith(`new-arrivals/${m.snapshot}/browse-`)||!/^new-arrivals\/\d{14,20}\/browse-\d+\.json$/.test(part)))throw new Error('Invalid collection index.');
     const items:SearchResult[]=[];
     for(let offset=0;offset<parts.length;offset+=4){const batch=await Promise.all(parts.slice(offset,offset+4).map((part:string)=>getCatalogJson(part)));
      for(const part of batch){if(part?.version!==1||!Array.isArray(part.items)||part.items.length>500)throw new Error('Invalid collection page.');items.push(...part.items);}
      // A first install can paint real cards after the first bounded batch.
      if(!hadCache && offset===0)notifyReady(await productsInSteps(items));
      await yieldToUI();
     }
     if(items.length!==data.count)throw new Error('The collection download is incomplete. Please try again.');
     data={version:1,items};
    }
    if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
   }
   if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
   const items=await productsInSteps(data.items);
   memory={file,items};
   // Save in the background, in small pieces, after the new catalog is live.
   void saveChunked(file,data.items);
   return items;
  })().then(withWebPicks).finally(()=>{flight=null;});
  return flight;
 },
 async getFullProduct(item: SearchResult): Promise<SearchResult> {
  let current = latestDetailItem(item);
  if(isMixedZaraGallery(current)) {
   // A card from disk or an open preview can outlive the catalog revision.
   // Find the corrected offer by ID before requesting any full gallery.
   await (flight ?? catalogBrowseService.loadIndex(true)).catch(() => undefined);
   current = latestDetailItem(current);
   if(isMixedZaraGallery(current)) {
    return sourceBrand({...current, enrichedData:{...current.enrichedData, images:[current.image]}});
   }
  }
  const file=current.catalog?.detailPage;
  if(!file || !detailPath.test(file))return sourceBrand(current);
  let pending=detailPages.get(file);
  if(!pending){if(detailPages.size>=32)detailPages.delete(detailPages.keys().next().value!);pending=getCatalogJson(file).then(data=>{if(data?.version!==1||!Array.isArray(data.items)||data.items.length>20)throw new Error('Unable to load product photos.');return data.items;}).catch(error=>{detailPages.delete(file);throw error;});detailPages.set(file,pending);}
  const full=(await pending).find(p=>p.id===current.id);
  if(!full || !isValidCatalogProduct(full,current.catalog!.country,'all'))throw new Error('Unable to load product photos.');
  // Detail pages do not carry their own path. Preserve it for future opens and saves.
  return sourceBrand({...full, catalog:{...full.catalog!, detailPage:file}});
 },
};
