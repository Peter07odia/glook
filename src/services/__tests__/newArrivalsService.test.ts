import AsyncStorage from '@react-native-async-storage/async-storage';
jest.mock('@react-native-async-storage/async-storage',()=>require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../../lib/supabase',()=>({supabase:{storage:{from:()=>({getPublicUrl:(file:string)=>({data:{publicUrl:`https://catalog.example/${file}`}})})}}}));
import { getCatalogManifest, newArrivalsService, isValidCatalogProduct } from '../newArrivalsService';
const manifest={version:1,snapshot:'20261114000000000',collectedAt:'2026-11-14T00:00:00Z',streams:{'US:men':{count:22,pages:2},'CA:men':{count:0,pages:0}}};
const product=(id:string)=>({id:`apify_${id}`,title:'Coat',image:'https://image.hm.com/coat.jpg',url:'https://www2.hm.com/en_us/productpage.1.html',catalog:{adult:true,country:'US',department:'men',currency:'USD'},enrichedData:{images:['https://image.hm.com/coat.jpg']}});
describe('New Arrivals catalog paging',()=>{
 beforeEach(async()=>{await AsyncStorage.clear();global.fetch=jest.fn() as any;});
 it('bypasses the HTTP cache on app launch while sharing the in-memory manifest within its TTL',async()=>{
  (fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>manifest});
  await expect(getCatalogManifest(false)).resolves.toEqual(manifest);
  await expect(getCatalogManifest(false)).resolves.toEqual(manifest);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect((fetch as jest.Mock).mock.calls[0][0]).toMatch(/manifest\.json\?refresh=\d+$/);
 });
 it('fetches immutable successive pages without calling a search provider',async()=>{
  (fetch as jest.Mock).mockResolvedValueOnce({ok:true,json:async()=>manifest}).mockResolvedValueOnce({ok:true,json:async()=>({version:1,items:[product('1')]})}).mockResolvedValueOnce({ok:true,json:async()=>({version:1,items:[product('2')]})});
  const first=await newArrivalsService.getPage({country:'US',department:'men',forceRefresh:true});
  const second=await newArrivalsService.getPage({country:'US',department:'men',cursor:first.nextCursor});
  expect(first.items[0].id).toBe('apify_1');expect(second.items[0].id).toBe('apify_2');expect(second.nextCursor).toBeNull();
  expect((fetch as jest.Mock).mock.calls[2][0]).toContain('/US-men/2.json');
 });
 it('never falls back to US products for an empty Canadian stream',async()=>{
  (fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>manifest});
  const result=await newArrivalsService.getPage({country:'CA',department:'men',forceRefresh:true});
  expect(result.items).toEqual([]);expect(result.nextCursor).toBeNull();
 });
 it('skips an all-shoe page and returns clothing from the next page',async()=>{
  (fetch as jest.Mock).mockResolvedValueOnce({ok:true,json:async()=>manifest})
   .mockResolvedValueOnce({ok:true,json:async()=>({version:1,items:[{...product('shoe'),title:'Cloudnova sneakers'}]})})
   .mockResolvedValueOnce({ok:true,json:async()=>({version:1,items:[product('coat')]})});
  const result=await newArrivalsService.getPage({country:'US',department:'men',forceRefresh:true});
  expect(result.items.map(item=>item.id)).toEqual(['apify_coat']);
  expect(result.nextCursor).toBeNull();
  expect((fetch as jest.Mock).mock.calls).toHaveLength(3);
 });
 it('rejects nonadult, mismatched-country and mismatched-department records',()=>{
  expect(isValidCatalogProduct(product('1'),'US','men')).toBe(true);
  expect(isValidCatalogProduct({...product('1'),catalog:{...product('1').catalog,adult:false}},'US','men')).toBe(false);
  expect(isValidCatalogProduct(product('1'),'CA','men')).toBe(false);
  expect(isValidCatalogProduct(product('1'),'US','women')).toBe(false);
 });
 it('rejects a cursor from another country',async()=>{
  await expect(newArrivalsService.getPage({country:'CA',department:'men',cursor:{snapshot:manifest.snapshot,stream:'US:men',page:1,pages:2}})).rejects.toThrow('Invalid New Arrivals page');
 });
 it('loads footwear from its own stream without mixing clothing into it',async()=>{
  const shoe={...product('boot'),title:'Leather boot',catalog:{...product('boot').catalog,kind:'footwear'}};
  const withFootwear={...manifest,streams:{...manifest.streams,'US:men:footwear':{count:1,pages:1}}};
  (fetch as jest.Mock).mockResolvedValueOnce({ok:true,json:async()=>withFootwear})
   .mockResolvedValueOnce({ok:true,json:async()=>({version:1,items:[shoe,product('coat')]})});
  const result=await newArrivalsService.getPage({country:'US',department:'men',category:'footwear',forceRefresh:true});
  expect(result.items.map(item=>item.id)).toEqual(['apify_boot']);
  expect((fetch as jest.Mock).mock.calls[1][0]).toContain('/US-men-footwear/1.json');
 });
});
