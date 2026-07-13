import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWardrobeGraph } from '../wardrobeGraphService';
import type { PlannedDay } from '../../features/planner/types';
import type { RichWardrobeItem } from '../wardrobeContextService';

const richItems: RichWardrobeItem[] = [
  { id: 'alpha-1', name: 'Alpha Top', category: 'tops' },
  { id: 'beta-1', name: 'Beta Pants', category: 'bottoms' },
];

const plannedDay = (date: string, names: [string, string]): PlannedDay => ({
  date,
  outfit: {
    name: `${names[0]} fit`,
    createdAt: 1000,
    items: names.map((name, index) => ({
      id: `${date}-${index}`,
      name,
      source: 'wardrobe' as const,
    })),
  },
});

describe('wardrobeGraphService cache isolation', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('does not reuse cached graph data for different planner histories', async () => {
    const firstPlanner: Record<string, PlannedDay> = {
      '2026-06-18': plannedDay('2026-06-18', ['Alpha Top', 'Beta Pants']),
    };
    const secondPlanner: Record<string, PlannedDay> = {
      '2026-06-19': plannedDay('2026-06-19', ['Gamma Shirt', 'Delta Jeans']),
    };

    const firstGraph = await getWardrobeGraph(firstPlanner, richItems);
    const secondGraph = await getWardrobeGraph(secondPlanner, richItems);

    expect(firstGraph.itemPairings[0].items).toEqual(['alpha top', 'beta pants']);
    expect(secondGraph.itemPairings[0].items).toEqual(['delta jeans', 'gamma shirt']);
  });
});
