import AsyncStorage from '@react-native-async-storage/async-storage';

export interface DiscoverVisitHistory { generation: number; shown: Array<[string, number]> }
const LIMIT = 1200;
const key = (user: string) => `discover_visits_v1:${user}`;
let writes = Promise.resolve();
export async function readDiscoverHistory(user: string): Promise<DiscoverVisitHistory> {
  await writes;
  try {
    const data = JSON.parse(await AsyncStorage.getItem(key(user)) || 'null');
    if (data?.version === 1 && Number.isSafeInteger(data.generation) && data.generation >= 0 && Array.isArray(data.shown)) {
      return { generation: data.generation, shown: data.shown.filter((entry: unknown) => Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1])).slice(-LIMIT) };
    }
  } catch { /* Browsing still works without history. */ }
  return { generation: 0, shown: [] };
}
export function saveDiscoverHistory(user: string, generation: number, shown: ReadonlyMap<string, number>): void {
  const data = JSON.stringify({ version: 1, generation, shown: [...shown].sort((a,b)=>a[1]-b[1]).slice(-LIMIT) });
  // Preserve exposure order when navigation, pagination and app suspension overlap.
  writes = writes.catch(()=>{}).then(()=>AsyncStorage.setItem(key(user),data)).catch(()=>{});
}
