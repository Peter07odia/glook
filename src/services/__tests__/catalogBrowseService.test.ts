const mockJson=jest.fn(),mockManifest=jest.fn(),mockWrite=jest.fn().mockResolvedValue(undefined),mockRead=jest.fn();
jest.mock('../newArrivalsService',()=>({getCatalogJson:(...args:any[])=>mockJson(...args),getCatalogManifest:(...args:any[])=>mockManifest(...args),isValidCatalogProduct:(p:any,c:string)=>p.catalog?.country===c&&p.catalog?.adult===true}));
const mockFiles=new Map<string,string>();
jest.mock('expo-file-system/legacy',()=>({cacheDirectory:'file:///cache/',
 writeAsStringAsync:(...args:any[])=>{mockFiles.set(args[0],args[1]);return mockWrite(...args);},
 readAsStringAsync:(...args:any[])=>mockRead(...args),
 makeDirectoryAsync:async()=>{},readDirectoryAsync:async()=>[],deleteAsync:async()=>{}}));
// The nightly web-picks file is a separate download; these tests count the scraper catalog's files.
const catalogCalls=()=>mockJson.mock.calls.filter(call=>call[0]!=='web-picks/index.json');
const flush=async()=>{for(let i=0;i<40;i++)await new Promise(done=>setTimeout(done,0));};
const snapshot='20261115142957181',file=`new-arrivals/${snapshot}/browse.json`,detail=`new-arrivals/${snapshot}/US-all/1.json`;
const item={id:'apify_1',title:'Hoodie',image:'https://img/front',catalog:{adult:true,country:'US',detailPage:detail},enrichedData:{images:['https://img/front']}};
describe('catalog index and full gallery hydration',()=>{
 afterEach(async()=>{await flush();});
 beforeEach(()=>{jest.resetModules();jest.clearAllMocks();mockFiles.clear();mockRead.mockReset();mockManifest.mockResolvedValue({snapshot,browseIndex:{file}});});
 it('loads and caches one complete index, then hydrates the actual source gallery',async()=>{
  const full={...item,description:'Source description',enrichedData:{images:['https://img/front','https://img/back']}};
  mockJson.mockImplementation(async path=>path===file?{version:1,items:[item]}:{version:1,items:[full]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  expect(await s.loadIndex()).toEqual([item]);expect(await s.loadIndex()).toEqual([item]);
  expect(catalogCalls()).toHaveLength(1);
  expect(await s.getFullProduct(item)).toEqual(full);expect(await s.getFullProduct(item)).toEqual(full);
  expect(catalogCalls()).toHaveLength(2);
 });
 it('a launch prefetch hands the screen its items immediately and shares the one download',async()=>{
  mockJson.mockImplementation(async()=>({version:1,items:[item]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  s.prefetch();await flush();
  const onReady=jest.fn();
  const pending=s.loadIndex(false,onReady);
  expect(onReady).toHaveBeenCalledWith([item]);
  expect(await pending).toEqual([item]);
  expect(catalogCalls()).toHaveLength(1);
 });
 it('a failed launch prefetch stays silent and the screen can still load',async()=>{
  mockManifest.mockRejectedValueOnce(new Error('offline'));
  mockJson.mockImplementation(async()=>({version:1,items:[item]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  s.prefetch();await flush();
  expect(await s.loadIndex()).toEqual([item]);
 });
 it('a launch prefetch hands the screen its items immediately and shares the one download',async()=>{
  mockJson.mockImplementation(async()=>({version:1,items:[item]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  s.prefetch();await flush();
  const onReady=jest.fn();
  const pending=s.loadIndex(false,onReady);
  expect(onReady).toHaveBeenCalledWith([item]);
  expect(await pending).toEqual([item]);
  expect(mockJson).toHaveBeenCalledTimes(1);
 });
 it('a failed launch prefetch stays silent and the screen can still load',async()=>{
  mockManifest.mockRejectedValueOnce(new Error('offline'));
  mockJson.mockImplementation(async()=>({version:1,items:[item]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  s.prefetch();await flush();
  expect(await s.loadIndex()).toEqual([item]);
 });
 it('retries a failed detail page rather than saving a permanently rejected promise',async()=>{
  mockJson.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({version:1,items:[item]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.getFullProduct(item)).rejects.toThrow('offline');await expect(s.getFullProduct(item)).resolves.toEqual(item);
 });
 it('rejects an index pointer outside the published snapshot',async()=>{
  mockManifest.mockResolvedValue({snapshot,browseIndex:{file:'new-arrivals/other/browse.json'}});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).rejects.toThrow('being prepared');expect(catalogCalls()).toHaveLength(0);
 });
 it('assembles bounded index parts while keeping their exact snapshot references',async()=>{
  const part1=`new-arrivals/${snapshot}/browse-1.json`,part2=`new-arrivals/${snapshot}/browse-2.json`,second={...item,id:'apify_2'};
  mockJson.mockImplementation(async(path:string)=>path===file?{version:1,count:2,parts:[part1,part2]}:{version:1,items:[path===part1?item:second]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toEqual([item,second]);expect(catalogCalls()).toHaveLength(3);
 });
 it('rejects a part outside the snapshot before making its request',async()=>{
  mockJson.mockResolvedValue({version:1,count:1,parts:['https://other.example/data.json']});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).rejects.toThrow('Invalid collection index');expect(catalogCalls()).toHaveLength(1);
 });
 it('reuses the matching immutable on-disk index without redownloading it',async()=>{
  mockJson.mockRejectedValue(new Error('offline'));mockRead.mockResolvedValue(JSON.stringify({file,data:{version:1,items:[item]}}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toEqual([item]);expect(catalogCalls()).toHaveLength(0);
 });
 it('forces one fresh manifest check after an ordinary in-flight load and coalesces overlapping pulls',async()=>{
  let release!: (value:unknown)=>void;
  const pending=new Promise(resolve=>{release=resolve;});
  const nextSnapshot='20261115170004487',nextFile=`new-arrivals/${nextSnapshot}/browse.json`,added={...item,id:'apify_new'};
  mockManifest.mockReturnValueOnce(pending).mockResolvedValue({snapshot:nextSnapshot,browseIndex:{file:nextFile}});
  mockJson.mockImplementation(async path=>({version:1,items:path===file?[item]:[item,added]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  const initial=s.loadIndex(),first=s.loadIndex(true),second=s.loadIndex(true);
  await new Promise(resolve=>setImmediate(resolve));
  expect(mockManifest).toHaveBeenCalledTimes(1);
  release({snapshot,browseIndex:{file}});
  await expect(initial).resolves.toEqual([item]);
  await expect(first).resolves.toEqual([item,added]);
  await expect(second).resolves.toEqual([item,added]);
  expect(mockManifest.mock.calls).toEqual([[false],[true]]);
 });
 it('still checks the manifest on a forced refresh while reusing an unchanged immutable index',async()=>{
  mockJson.mockResolvedValue({version:1,items:[item]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await s.loadIndex();await s.loadIndex(true);
  expect(mockManifest.mock.calls).toEqual([[false],[true]]);
  expect(catalogCalls()).toHaveLength(1);
 });
 it('shows a previous validated disk snapshot before a slow manifest request finishes',async()=>{
  const olderFile='new-arrivals/20261114000000000/browse.json';
  mockRead.mockResolvedValue(JSON.stringify({file:olderFile,data:{version:1,items:[item]}}));
  let resolve!: (value:unknown)=>void;
  mockManifest.mockReturnValue(new Promise(done=>{resolve=done;}));
  mockJson.mockResolvedValue({version:1,items:[item,{...item,id:'apify_new'}]});
  const ready=jest.fn(),{catalogBrowseService:s}=require('../catalogBrowseService');
  const pending=s.loadIndex(false,ready);
  await flush();
  expect(ready).toHaveBeenCalledWith([item]);
  expect(catalogCalls()).toHaveLength(0);
  resolve({snapshot,browseIndex:{file}});
  await expect(pending).resolves.toHaveLength(2);
 });
 it('keeps saved cards available when the network is offline and never overwrites the cache with partial data',async()=>{
  const saved=JSON.stringify({file,data:{version:1,items:[item]}});
  mockRead.mockResolvedValue(saved);mockManifest.mockRejectedValue(new Error('Offline'));
  const ready=jest.fn(),{catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex(false,ready)).rejects.toThrow('Offline');
  expect(ready).toHaveBeenCalledWith([item]);
  await flush();
  // Only the one-time move of the same saved catalog into pieces; nothing partial.
  const index=mockFiles.get('file:///cache/discover-browse-v2/index.json');
  expect(index&&JSON.parse(index)).toEqual({version:2,file,count:1,chunks:1});
 });
 it('delivers first-install cards before the remaining index parts finish, caching only the complete index',async()=>{
  const parts=Array.from({length:5},(_,i)=>`new-arrivals/${snapshot}/browse-${i+1}.json`);
  let resolve!: (value:unknown)=>void;
  const final=new Promise(done=>{resolve=done;});
  mockJson.mockImplementation(async(path:string)=>path===file?{version:1,count:5,parts}:path===parts[4]?final:{version:1,items:[{...item,id:path}]});
  const ready=jest.fn(),{catalogBrowseService:s}=require('../catalogBrowseService');
  const pending=s.loadIndex(false,ready);
  await flush();
  expect(ready.mock.calls[0][0]).toHaveLength(4);expect(mockWrite).not.toHaveBeenCalled();
  resolve({version:1,items:[{...item,id:'apify_last'}]});
  await expect(pending).resolves.toHaveLength(5);
  await flush();
  // Saved in small pieces, with the pointer written last.
  const writes=mockWrite.mock.calls.map(([path])=>path);
  expect(writes.at(-1)).toBe('file:///cache/discover-browse-v2/index.json');
  expect(JSON.parse(mockFiles.get('file:///cache/discover-browse-v2/index.json')!)).toEqual({version:2,file,count:5,chunks:1});
 });

 it('restores the catalog saved in pieces without the network and checks every piece',async()=>{
  const items=Array.from({length:1200},(_,i)=>({...item,id:`apify_${i}`}));
  const dir=`file:///cache/discover-browse-v2/${snapshot}/`;
  const files:Record<string,string>={'file:///cache/discover-browse-v2/index.json':JSON.stringify({version:2,file,count:1200,chunks:3})};
  for(let i=0;i<3;i++)files[`${dir}${i}.json`]=JSON.stringify(items.slice(i*500,(i+1)*500));
  mockRead.mockImplementation(async(path:string)=>{if(!(path in files))throw new Error('missing');return files[path];});
  mockJson.mockRejectedValue(new Error('offline'));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toHaveLength(1200);
  expect(catalogCalls()).toHaveLength(0);
 });

 it('ignores a piece-saved catalog whose pieces do not add up',async()=>{
  const dir=`file:///cache/discover-browse-v2/${snapshot}/`;
  const files:Record<string,string>={'file:///cache/discover-browse-v2/index.json':JSON.stringify({version:2,file,count:9,chunks:1}),[`${dir}0.json`]:JSON.stringify([item])};
  mockRead.mockImplementation(async(path:string)=>{if(!(path in files))throw new Error('missing');return files[path];});
  mockJson.mockResolvedValue({version:1,items:[item,{...item,id:'apify_2'}]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toHaveLength(2);
 });

 const mixedSnapshot = '20261117064515255';
 const staleDetail = `new-arrivals/${mixedSnapshot}/US-all/22.json`;
 const staleShirt = {
  ...item, id: 'apify_slim_fit_shirt', title: 'SLIM FIT SHIRT',
  catalog: {...item.catalog, retailer: 'zara', department: 'men', detailPage: staleDetail},
  enrichedData: {images: ['https://img/front', 'https://img/dark-brown']},
 };
 const fixedSnapshot = '20261118015832464';
 const fixedFile = `new-arrivals/${fixedSnapshot}/browse.json`;
 const fixedShirt = {
  ...staleShirt, catalog: {...staleShirt.catalog, detailPage: `new-arrivals/${fixedSnapshot}/US-all/23.json`, colorFamilyId: 'color_slim_fit_shirt'},
  enrichedData: {images: ['https://img/front', 'https://img/back']},
 };

 it('opens the corrected gallery when a card still carries the old Zara snapshot path',async()=>{
  mockManifest.mockResolvedValue({snapshot:fixedSnapshot,browseIndex:{file:fixedFile}});
  mockJson.mockImplementation(async path=>path===fixedFile?{version:1,items:[fixedShirt]}
   :path===fixedShirt.catalog.detailPage?{version:1,items:[{...fixedShirt,catalog:{...fixedShirt.catalog,detailPage:undefined}}]}
   :{version:1,items:[]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.getFullProduct(staleShirt)).resolves.toEqual(fixedShirt);
  expect(catalogCalls().map(([path])=>path)).toEqual([fixedFile,fixedShirt.catalog.detailPage]);
 });

 it('keeps only the selected hero when the corrected Zara listing cannot load',async()=>{
  mockManifest.mockRejectedValue(new Error('Offline'));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  const fallback=await s.getFullProduct(staleShirt);
  expect(fallback.enrichedData.images).toEqual([staleShirt.image]);
  expect(catalogCalls()).toHaveLength(0);
 });

 it('waits for an in-flight catalog check before opening a stale Zara card',async()=>{
  let resolve!: (value:unknown)=>void;
  mockManifest.mockReturnValue(new Promise(done=>{resolve=done;}));
  mockJson.mockResolvedValue({version:1,items:[fixedShirt]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  const refreshing=s.loadIndex();
  const opened=s.getFullProduct(staleShirt);
  expect(catalogCalls()).toHaveLength(0);
  resolve({snapshot:fixedSnapshot,browseIndex:{file:fixedFile}});
  await refreshing;
  await expect(opened).resolves.toEqual(fixedShirt);
  expect(mockManifest).toHaveBeenCalledTimes(1);
  expect(mockJson).not.toHaveBeenCalledWith(staleDetail);
 });

 it('adds the nightly web picks to the catalog, and ignores a missing or invalid file',async()=>{
  const web={id:'apify_web_1775877576444125703',title:'Air Force 1',image:'https://img/af1',catalog:{adult:true,country:'US'},enrichedData:{images:['https://img/af1','https://img/af1b']}};
  const notWeb={...web,id:'apify_sneaky'};
  mockJson.mockImplementation(async path=>path==='web-picks/index.json'?{version:1,items:[web,notWeb,item]}:{version:1,items:[item]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  expect(await s.loadIndex()).toEqual([item,web]);
  jest.resetModules();
  mockJson.mockImplementation(async path=>{if(path==='web-picks/index.json')throw new Error('404');return {version:1,items:[item]};});
  const {catalogBrowseService:fresh}=require('../catalogBrowseService');
  expect(await fresh.loadIndex()).toEqual([item]);
 });
});
