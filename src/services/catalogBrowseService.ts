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
const validFile = (file: unknown): file is string => typeof file === 'string' && /^new-arrivals\/\d{14,20}\/browse\.json$/.test(file);
const products = (items: unknown[]): SearchResult[] => items.filter((p:any)=>['US','CA'].includes(p?.catalog?.country)&&isValidCatalogProduct(p,p.catalog.country,'all')).map(p=>sourceBrand(p as SearchResult));
const notifyReady = (items: SearchResult[]) => { for (const listener of readyListeners) listener(items); };
async function restoreIndex() {
 if(memory || !cacheFile)return;
 try {
  const saved=JSON.parse(await FileSystem.readAsStringAsync(cacheFile));
  if(validFile(saved.file)&&saved.data?.version===1&&Array.isArray(saved.data.items)&&saved.data.items.length<=30000)memory={file:saved.file,items:products(saved.data.items)};
 } catch { /* A missing or damaged disk cache falls back to the network. */ }
}
export const catalogBrowseService = {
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
      if(!hadCache && offset===0)notifyReady(products(items));
     }
     if(items.length!==data.count)throw new Error('The collection download is incomplete. Please try again.');
     data={version:1,items};
    }
    if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
    if(cacheFile)await FileSystem.writeAsStringAsync(cacheFile,JSON.stringify({file,data})).catch(()=>{});
   }
   if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
   const items=products(data.items);
   memory={file,items};return items;
  })().finally(()=>{flight=null;});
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
