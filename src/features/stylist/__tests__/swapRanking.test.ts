import { DEFAULT_SWAP_REQUIREMENT, rankSwapCandidates, rankWardrobeSwapCandidates } from '../engine/swapRanking';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { EngineItem } from '../engine/engineItem';
import type { DayRequirement, StylistAttributes } from '../types';
import type { WardrobeCategory } from '../../planner/types';

const ATTRS: StylistAttributes = {
  formality: 3,
  warmth: 3,
  colorFamily: 'black',
  colorValue: 'dark',
  isNeutral: true,
  patternScale: 'solid',
  statement: false,
  coverage: 'medium',
  activity: 'everyday',
  effectiveGender: 'unisex',
  source: 'heuristic',
};

const item = (name: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): EngineItem => ({
  id: name.toLowerCase().replace(/\s+/g, '-'),
  name,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
});

const REQ: DayRequirement = {
  date: '2026-11-16',
  formality: [3, 3],
  warmth: [2, 4],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Test',
};

const red = { colorFamily: 'red' as const, colorValue: 'mid' as const, isNeutral: false, statement: true };

describe('rankSwapCandidates', () => {
  const top = item('Red Silk Top', 'tops', red);
  const trousers = item('Black Trousers', 'bottoms');
  const shoes = item('Black Loafers', 'footwear');

  it('ranks the candidate that makes the best outfit first', () => {
    const plainFlats = item('Grey Flats', 'footwear', { colorFamily: 'grey' });
    const redPumps = item('Red Pumps', 'footwear', red);
    const ranked = rankSwapCandidates([top, trousers, shoes], 2, [plainFlats, redPumps], REQ);
    // The red pumps repeat the top's red (a bridge), the grey flats bridge nothing.
    expect(ranked.map(r => r.item.id)).toEqual(['red-pumps', 'grey-flats']);
    expect(ranked.every(r => !r.lessIdeal)).toBe(true);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });

  it('puts rule-breaking candidates last and flags them, never dropping them', () => {
    const gym = item('Black Running Tights', 'bottoms', { activity: 'athletic' });
    const gown = item('Black Satin Trousers', 'bottoms', { formality: 5 });
    const jeans = item('Black Jeans', 'bottoms');
    const ranked = rankSwapCandidates([top, trousers, shoes], 1, [gym, gown, jeans], REQ);
    expect(ranked).toHaveLength(3);
    expect(ranked[0].item.id).toBe('black-jeans');
    expect(ranked[0].lessIdeal).toBe(false);
    expect(ranked.slice(1).every(r => r.lessIdeal)).toBe(true);
  });

  it('does not blame a candidate for what the rest of the outfit already lacks', () => {
    // No shoes yet: composition fails with any top, so it must not mark the tops less ideal.
    const ranked = rankSwapCandidates([trousers], 1, [top, item('Black Tee', 'tops')], REQ);
    expect(ranked.every(r => !r.lessIdeal)).toBe(true);
  });

  it('keeps the input order for ties and skips unresolved outfit slots', () => {
    const a = item('Black Tee', 'tops');
    const b = item('Black Tank', 'tops');
    const ranked = rankSwapCandidates([null, trousers, shoes], 0, [a, b], DEFAULT_SWAP_REQUIREMENT);
    expect(ranked.map(r => r.item.id)).toEqual(['black-tee', 'black-tank']);
  });
});

describe('rankWardrobeSwapCandidates', () => {
  const saved = (over: Partial<SavedWardrobeItem> & { id: string; name: string }): SavedWardrobeItem =>
    ({
      membership_id: `m-${over.id}`,
      is_favorite: false,
      image_url: 'img.jpg',
      source_type: 'user_upload',
      category_type: 'tops',
      gender_target: 'unisex',
      ...over,
    }) as SavedWardrobeItem;

  it('ranks saved candidates through engine items and keeps every candidate', () => {
    const top = saved({ id: 't', name: 'Red Silk Top', color: 'red' } as Partial<SavedWardrobeItem> & { id: string; name: string });
    const trousers = saved({ id: 'b', name: 'Black Trousers', category_type: 'bottoms', color: 'black' } as Partial<SavedWardrobeItem> & { id: string; name: string });
    const flats = saved({ id: 'f1', name: 'Grey Flats', category_type: 'footwear', color: 'grey' } as Partial<SavedWardrobeItem> & { id: string; name: string });
    const pumps = saved({ id: 'f2', name: 'Red Pumps', category_type: 'footwear', color: 'red' } as Partial<SavedWardrobeItem> & { id: string; name: string });
    const outfitItems = [
      { id: 'x1', name: top.name, wardrobeItemId: 't', source: 'wardrobe' as const },
      { id: 'x2', name: trousers.name, wardrobeItemId: 'b', source: 'wardrobe' as const },
      { id: 'x3', name: 'Web Loafers', source: 'suggestion' as const },
    ];
    const ranked = rankWardrobeSwapCandidates({
      outfitItems,
      slotIndex: 2,
      candidates: [flats, pumps],
      wardrobeItems: [top, trousers, flats, pumps],
      req: null,
    });
    expect(ranked.map(r => r.item.id)).toEqual(['f2', 'f1']);
  });
});
