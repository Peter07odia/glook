import AsyncStorage from '@react-native-async-storage/async-storage';
import { readDiscoverHistory, saveDiscoverHistory } from '../discoverVisitHistory';

describe('Discover visit history',()=>{
 beforeEach(async()=>{await AsyncStorage.clear();});
 it('persists bounded history separately for each user and awaits queued writes on reopen',async()=>{
  const shown=new Map(Array.from({length:1300},(_,i)=>['piece-'+i,i] as [string,number]));
  saveDiscoverHistory('a',2,shown);saveDiscoverHistory('a',3,shown);
  const saved=await readDiscoverHistory('a');
  expect(saved.generation).toBe(3);expect(saved.shown).toHaveLength(1200);expect(saved.shown[0][0]).toBe('piece-100');
  expect(await readDiscoverHistory('b')).toEqual({generation:0,shown:[]});
 });
 it('ignores corrupt history so it cannot block browsing',async()=>{
  await AsyncStorage.setItem('discover_visits_v1:a','broken');
  expect(await readDiscoverHistory('a')).toEqual({generation:0,shown:[]});
 });
});
