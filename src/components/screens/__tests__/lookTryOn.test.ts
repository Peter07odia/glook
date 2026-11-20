import type { Hotspot } from '../../../services/hotspotModel';
import type { SearchResult } from '../../../services/search';
import {
  chooseLookMatch, lookSlotForLabel, planLookPieces, swapLookMatch, toOutfitPieces, MAX_LOOK_ACCESSORIES, type LookPiece,
} from '../lookTryOn';

const spot = (label: string, bbox: Hotspot['bbox'], confidence = .9, kind: Hotspot['kind'] = 'piece'): Hotspot =>
  ({ label, description: label, bbox, confidence, kind, detectionVersion: 4 });
const product = (id: string, extra: Partial<SearchResult> = {}): SearchResult =>
  ({ id, title: `Product ${id}`, brand: 'Brand', url: `https://shop.test/${id}`, image: `https://img.test/${id}.jpg`, ...extra } as SearchResult);

describe('lookSlotForLabel', () => {
  it('maps detector labels the canvas does not name directly', () => {
    expect(lookSlotForLabel('sweater')).toBe('tops');
    expect(lookSlotForLabel('blazer')).toBe('outerwear');
    expect(lookSlotForLabel('jeans')).toBe('bottoms');
    expect(lookSlotForLabel('sneakers')).toBe('shoes');
    expect(lookSlotForLabel('sunglasses')).toBe('accessories');
    expect(lookSlotForLabel('tie')).toBe('accessories');
    expect(lookSlotForLabel('cardigan')).toBe('tops');
    expect(lookSlotForLabel('set')).toBe('outfit_set');
  });
  it('ignores manual selections, which have no garment type', () => {
    expect(lookSlotForLabel('item')).toBeNull();
  });
});

describe('planLookPieces', () => {
  it('returns one piece per slot, head to toe', () => {
    const plan = planLookPieces([
      spot('shoes', { x: .3, y: .85, w: .3, h: .1 }),
      spot('shirt', { x: .2, y: .2, w: .5, h: .3 }),
      spot('jeans', { x: .2, y: .5, w: .5, h: .35 }),
    ]);
    expect(plan.map(piece => piece.slot)).toEqual(['tops', 'bottoms', 'shoes']);
  });

  it('keeps the more confident of two pieces competing for one slot', () => {
    const plan = planLookPieces([
      spot('top', { x: .2, y: .2, w: .5, h: .3 }, .7),
      spot('shirt', { x: .25, y: .22, w: .4, h: .25 }, .95),
    ]);
    expect(plan).toHaveLength(1);
    expect(plan[0].hotspot.label).toBe('shirt');
  });

  it('does not stage a top and bottom alongside a more confident dress', () => {
    const plan = planLookPieces([
      spot('dress', { x: .2, y: .2, w: .5, h: .6 }, .95),
      spot('top', { x: .2, y: .2, w: .5, h: .2 }, .6),
      spot('shoes', { x: .3, y: .85, w: .3, h: .1 }, .8),
    ]);
    expect(plan.map(piece => piece.slot)).toEqual(['dress', 'shoes']);
  });

  it('shops a set piece by piece when its garments were detected individually', () => {
    const plan = planLookPieces([
      { ...spot('set', { x: .1, y: .1, w: .8, h: .7 }, .99, 'set'), members: ['top', 'skirt'] },
      spot('top', { x: .2, y: .15, w: .5, h: .25 }, .8),
      spot('skirt', { x: .2, y: .45, w: .5, h: .3 }, .8),
    ]);
    expect(plan.map(piece => piece.slot)).toEqual(['tops', 'bottoms']);
  });

  it('keeps a set whole when nothing was detected inside it', () => {
    const plan = planLookPieces([
      { ...spot('set', { x: .1, y: .1, w: .8, h: .7 }, .9, 'set'), members: ['blazer', 'trousers'] },
      spot('shoes', { x: .3, y: .85, w: .3, h: .1 }, .8),
    ]);
    expect(plan.map(piece => piece.slot)).toEqual(['outfit_set', 'shoes']);
  });

  it('wears a shirt under a cardigan, with the cardigan as the outer layer', () => {
    const plan = planLookPieces([
      spot('hat', { x: .4, y: .05, w: .2, h: .08 }),
      spot('sunglasses', { x: .42, y: .12, w: .16, h: .04 }),
      spot('cardigan', { x: .2, y: .2, w: .6, h: .35 }, .95),
      spot('shirt', { x: .42, y: .2, w: .16, h: .1 }, .7),
      spot('tie', { x: .47, y: .22, w: .05, h: .12 }, .8),
      spot('trousers', { x: .3, y: .55, w: .4, h: .35 }),
      spot('sneakers', { x: .3, y: .9, w: .4, h: .08 }),
    ]);
    expect(Object.fromEntries(plan.map(piece => [piece.hotspot.label, piece.slot]))).toEqual({
      hat: 'accessories', sunglasses: 'accessories', cardigan: 'outerwear', shirt: 'tops',
      tie: 'accessories', trousers: 'bottoms', sneakers: 'shoes',
    });
  });

  it('keeps a vest over a tee as two layers, but a lone vest is the top', () => {
    expect(planLookPieces([spot('vest', { x: .2, y: .2, w: .5, h: .3 }), spot('t-shirt', { x: .2, y: .18, w: .55, h: .2 }, .7)])
      .map(piece => piece.slot).sort()).toEqual(['outerwear', 'tops']);
    expect(planLookPieces([spot('vest', { x: .2, y: .2, w: .5, h: .3 })]).map(piece => piece.slot)).toEqual(['tops']);
  });

  it('keeps one top when a jacket already takes the outer layer', () => {
    const plan = planLookPieces([
      spot('jacket', { x: .1, y: .2, w: .8, h: .4 }, .95),
      spot('sweater', { x: .3, y: .25, w: .4, h: .3 }, .9),
      spot('shirt', { x: .4, y: .22, w: .2, h: .1 }, .6),
    ]);
    expect(plan.map(piece => piece.hotspot.label).sort()).toEqual(['jacket', 'sweater']);
  });

  it('caps accessories at the canvas limit', () => {
    const plan = planLookPieces(['bag', 'hat', 'belt', 'sunglasses', 'jewelry'].map((label, index) =>
      spot(label, { x: .1, y: .1 * index, w: .1, h: .1 }, .9 - index * .01)));
    expect(plan).toHaveLength(MAX_LOOK_ACCESSORIES);
  });

  it('drops manual selections', () => {
    expect(planLookPieces([spot('item', { x: .1, y: .1, w: .5, h: .5 })])).toEqual([]);
  });
});

describe('chooseLookMatch', () => {
  it('takes the most relevant listing with an image and link', () => {
    const { match, alternatives } = chooseLookMatch([null, product('a', { image: undefined }), product('b'), product('c')]);
    expect(match?.id).toBe('b');
    expect(alternatives.map(item => item.id)).toEqual(['c']);
  });

  it('prefers a store-verified listing in the top four', () => {
    const verified = product('v', { finder: { status: 'verified' } });
    expect(chooseLookMatch([product('a'), product('b'), verified]).match?.id).toBe('v');
    expect(chooseLookMatch([product('a'), product('b'), product('c'), product('d'), verified]).match?.id).toBe('a');
  });

  it('returns no match when nothing is shoppable', () => {
    expect(chooseLookMatch([null, null]).match).toBeNull();
  });
});

describe('toOutfitPieces', () => {
  const base = planLookPieces([spot('shirt', { x: .2, y: .2, w: .5, h: .3 })])[0];
  const piece = (extra: Partial<LookPiece>): LookPiece =>
    ({ ...base, status: 'ready', included: true, match: null, alternatives: [], cropUrl: null, cropThumbnail: null, ...extra });

  it('wears the matched product and keeps its shop link', () => {
    const [out] = toOutfitPieces([piece({ match: product('p', { price: '$40' }) })], 7);
    expect(out).toMatchObject({ category: 'tops', image: 'https://img.test/p.jpg', name: 'Product p',
      shop: { url: 'https://shop.test/p', price: '$40' } });
  });

  it('falls back to the photo crop when there is no match', () => {
    const [out] = toOutfitPieces([piece({ cropUrl: 'https://crop.test/1.jpg' })], 7);
    expect(out).toMatchObject({ image: 'https://crop.test/1.jpg', name: 'Shirt from your photo' });
    expect(out.shop).toBeUndefined();
  });

  it('skips excluded, failed and still-searching pieces', () => {
    const pieces = [
      piece({ included: false, match: product('x') }),
      piece({ status: 'failed', cropUrl: 'https://crop.test/2.jpg' }),
      piece({ status: 'searching' }),
    ];
    expect(toOutfitPieces(pieces, 7)).toEqual([]);
  });
});

describe('swapLookMatch', () => {
  const base = planLookPieces([spot('shirt', { x: .2, y: .2, w: .5, h: .3 })])[0];
  const a = product('a'), b = product('b');
  const piece: LookPiece = { ...base, status: 'ready', included: true, match: a, alternatives: [b], cropUrl: 'https://crop.test/1.jpg', cropThumbnail: null };

  it('wears an alternative and keeps the previous match available', () => {
    const swapped = swapLookMatch(piece, b);
    expect(swapped.match).toBe(b);
    expect(swapped.alternatives).toEqual([a]);
  });

  it('switches to the photo crop and back without losing listings', () => {
    const photo = swapLookMatch(piece, null);
    expect(photo.match).toBeNull();
    expect(photo.alternatives).toEqual([a, b]);
    expect(swapLookMatch(photo, a)).toMatchObject({ match: a, alternatives: [b] });
  });
});
