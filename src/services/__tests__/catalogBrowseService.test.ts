const mockJson=jest.fn(),mockManifest=jest.fn(),mockWrite=jest.fn().mockResolvedValue(undefined),mockRead=jest.fn();
jest.mock('../newArrivalsService',()=>({getCatalogJson:(...args:any[])=>mockJson(...args),getCatalogManifest:(...args:any[])=>mockManifest(...args),isValidCatalogProduct:(p:any,c:string)=>p.catalog?.country===c&&p.catalog?.adult===true}));
jest.mock('expo-file-system/legacy',()=>({cacheDirectory:'file:///cache/',writeAsStringAsync:(...args:any[])=>mockWrite(...args),readAsStringAsync:(...args:any[])=>mockRead(...args)}));
const snapshot='20261115142957181',file=`new-arrivals/${snapshot}/browse.json`,detail=`new-arrivals/${snapshot}/US-all/1.json`;
const item={id:'apify_1',title:'Hoodie',image:'https://img/front',catalog:{adult:true,country:'US',detailPage:detail},enrichedData:{images:['https://img/front']}};
describe('catalog index and full gallery hydration',()=>{
 beforeEach(()=>{jest.resetModules();jest.clearAllMocks();mockRead.mockReset();mockManifest.mockResolvedValue({snapshot,browseIndex:{file}});});
 it('loads and caches one complete index, then hydrates the actual source gallery',async()=>{
  const full={...item,description:'Source description',enrichedData:{images:['https://img/front','https://img/back']}};
  mockJson.mockImplementation(async path=>path===file?{version:1,items:[item]}:{version:1,items:[full]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  expect(await s.loadIndex()).toEqual([item]);expect(await s.loadIndex()).toEqual([item]);
  expect(mockJson).toHaveBeenCalledTimes(1);
  expect(await s.getFullProduct(item)).toEqual(full);expect(await s.getFullProduct(item)).toEqual(full);
  expect(mockJson).toHaveBeenCalledTimes(2);
 });
 it('retries a failed detail page rather than saving a permanently rejected promise',async()=>{
  mockJson.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({version:1,items:[item]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.getFullProduct(item)).rejects.toThrow('offline');await expect(s.getFullProduct(item)).resolves.toEqual(item);
 });
 it('rejects an index pointer outside the published snapshot',async()=>{
  mockManifest.mockResolvedValue({snapshot,browseIndex:{file:'new-arrivals/other/browse.json'}});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).rejects.toThrow('being prepared');expect(mockJson).not.toHaveBeenCalled();
 });
 it('assembles bounded index parts while keeping their exact snapshot references',async()=>{
  const part1=`new-arrivals/${snapshot}/browse-1.json`,part2=`new-arrivals/${snapshot}/browse-2.json`,second={...item,id:'apify_2'};
  mockJson.mockImplementation(async(path:string)=>path===file?{version:1,count:2,parts:[part1,part2]}:{version:1,items:[path===part1?item:second]});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toEqual([item,second]);expect(mockJson).toHaveBeenCalledTimes(3);
 });
 it('rejects a part outside the snapshot before making its request',async()=>{
  mockJson.mockResolvedValue({version:1,count:1,parts:['https://other.example/data.json']});
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).rejects.toThrow('Invalid collection index');expect(mockJson).toHaveBeenCalledTimes(1);
 });
 it('reuses the matching immutable on-disk index without redownloading it',async()=>{
  mockJson.mockRejectedValue(new Error('offline'));mockRead.mockResolvedValue(JSON.stringify({file,data:{version:1,items:[item]}}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  await expect(s.loadIndex()).resolves.toEqual([item]);expect(mockJson).not.toHaveBeenCalled();
 });
 it('forces one fresh manifest check after an ordinary in-flight load and coalesces overlapping pulls',async()=>{
  let release!: (value:unknown)=>void;
  const pending=new Promise(resolve=>{release=resolve;});
  const nextSnapshot='20261115170004487',nextFile=`new-arrivals/${nextSnapshot}/browse.json`,added={...item,id:'apify_new'};
  mockManifest.mockReturnValueOnce(pending).mockResolvedValue({snapshot:nextSnapshot,browseIndex:{file:nextFile}});
  mockJson.mockImplementation(async path=>({version:1,items:path===file?[item]:[item,added]}));
  const {catalogBrowseService:s}=require('../catalogBrowseService');
  const initial=s.loadIndex(),first=s.loadIndex(true),second=s.loadIndex(true);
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
  expect(mockJson).toHaveBeenCalledTimes(1);
 });
});
