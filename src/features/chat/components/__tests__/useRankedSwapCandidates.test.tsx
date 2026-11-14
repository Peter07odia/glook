import React, { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import * as swapRanking from '../../../stylist/engine/swapRanking';
import { useRankedSwapCandidates } from '../useRankedSwapCandidates';
import type { SavedWardrobeItem } from '../../../../services/searchItemToWardrobeService';
import type { OutfitItem } from '../../../planner/types';

const saved = (id: string, name: string, category_type: string): SavedWardrobeItem =>
  ({ id, name, membership_id: `m-${id}`, is_favorite: false, image_url: 'i.jpg', source_type: 'user_upload', category_type, gender_target: 'unisex' }) as SavedWardrobeItem;

const wardrobe = [
  saved('t', 'Red Silk Top', 'tops'),
  saved('b', 'Black Trousers', 'bottoms'),
  saved('f1', 'Grey Flats', 'footwear'),
  saved('f2', 'Red Pumps', 'footwear'),
];
const outfitItems: OutfitItem[] = [
  { id: 'x1', name: 'Red Silk Top', wardrobeItemId: 't', source: 'wardrobe', category: 'tops' },
  { id: 'x2', name: 'Black Trousers', wardrobeItemId: 'b', source: 'wardrobe', category: 'bottoms' },
  { id: 'x3', name: 'Grey Flats', wardrobeItemId: 'f1', source: 'wardrobe', category: 'footwear' },
];

let result: ReturnType<typeof useRankedSwapCandidates> = [];
let bumpUnrelated: () => void = () => {};
let setSlot: (slot: number | null) => void = () => {};

function Harness() {
  const [, setUnrelated] = useState(0);
  const [slot, setSlotState] = useState<number | null>(2);
  bumpUnrelated = () => setUnrelated(n => n + 1);
  setSlot = setSlotState;
  result = useRankedSwapCandidates({
    slotIndex: slot,
    category: 'footwear',
    matchResults: undefined,
    outfitItems,
    wardrobeItems: wardrobe,
    req: null,
  });
  return null;
}

describe('useRankedSwapCandidates', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('ranks the open slot and does not recompute on an unrelated state change', () => {
    const spy = jest.spyOn(swapRanking, 'rankWardrobeSwapCandidates');
    const indexSpy = jest.spyOn(swapRanking, 'buildSwapIndex');
    act(() => { tree = create(<Harness />); });
    expect(result.map(r => r.item.id)).toEqual(['f2', 'f1']);
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => bumpUnrelated());
    act(() => bumpUnrelated());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(indexSpy).toHaveBeenCalledTimes(1);
    act(() => setSlot(null));
    expect(result).toEqual([]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    indexSpy.mockRestore();
  });
});
