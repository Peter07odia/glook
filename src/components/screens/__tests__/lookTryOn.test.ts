import type { Hotspot } from '../../../services/hotspotModel';
import type { SearchResult } from '../../../services/search';
import {
  chooseLookMatch, fitsLookPiece, lookSlotForLabel, planLookPieces, swapLookMatch, toOutfitPieces, MAX_LOOK_ACCESSORIES, type LookPiece,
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

  it('wears a set under an open coat instead of dropping it', () => {
    const plan = planLookPieces([
      spot('coat', { x: .2, y: .2, w: .5, h: .7 }, .95),
      { ...spot('set', { x: .33, y: .3, w: .25, h: .58 }, .92, 'set'), members: ['top', 'pants'] },
      spot('sneakers', { x: .3, y: .78, w: .3, h: .22 }, .9),
    ]);
    expect(plan.map(piece => piece.slot).sort()).toEqual(['outerwear', 'outfit_set', 'shoes']);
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

// Real garment-detection v5 output for the two photos reported on 2026-11-19.
const redVestPhoto: Hotspot[] = [
  spot('hat', { x: .33, y: .005, w: .32, h: .19 }, .95),
  spot('t-shirt', { x: .33, y: .29, w: .38, h: .22 }, .95),
  spot('vest', { x: .33, y: .29, w: .4, h: .32 }, .97),
  spot('watch', { x: .605, y: .36, w: .07, h: .06 }, .95),
  spot('jewelry', { x: .45, y: .48, w: .15, h: .1 }, .9),
  spot('trousers', { x: .33, y: .59, w: .45, h: .41 }, .97),
  spot('sneakers', { x: .33, y: .89, w: .45, h: .11 }, .96),
  spot('bag', { x: 0, y: .66, w: .38, h: .34 }, .98),
];
const cardiganPhoto: Hotspot[] = [
  spot('hat', { x: .35, y: .06, w: .29, h: .12 }, .95),
  spot('sunglasses', { x: .4, y: .22, w: .2, h: .04 }, .95),
  spot('cardigan', { x: .23, y: .32, w: .54, h: .37 }, .97),
  spot('shirt', { x: .39, y: .32, w: .21, h: .08 }, .9),
  spot('tie', { x: .44, y: .36, w: .11, h: .09 }, .95),
  spot('trousers', { x: .29, y: .62, w: .42, h: .31 }, .96),
  spot('sneakers', { x: .29, y: .89, w: .42, h: .09 }, .94),
];
const modes = (hotspots: Hotspot[]) => Object.fromEntries(planLookPieces(hotspots).map(p => [p.hotspot.label, p.searchMode]));

describe('search mode (real detections)', () => {
  it('searches the tee under the vest and the small accessories by description, the rest by image', () => {
    expect(modes(redVestPhoto)).toEqual({
      hat: 'image', 't-shirt': 'text', vest: 'image', watch: 'text', trousers: 'image', sneakers: 'image', bag: 'image',
    });
  });
  it('searches the shirt under the cardigan and the tie by description', () => {
    expect(modes(cardiganPhoto)).toEqual({
      hat: 'image', sunglasses: 'image', cardigan: 'image', shirt: 'text', tie: 'text', trousers: 'image', sneakers: 'image',
    });
  });
});

describe('fitsLookPiece (titles from the reported results)', () => {
  it('rejects a listing of a different kind of item', () => {
    expect(fitsLookPiece('GEWASSEN GILET MET STIKSELS - FLES | ZARA', 't-shirt')).toBe(false);
    expect(fitsLookPiece('Heavyweight Pleated Washed Jersey Longline Shorts', 'vest')).toBe(false);
    expect(fitsLookPiece('49" Red Aluminum Composite Sheet', 'watch')).toBe(false);
  });
  it('keeps the right kind of item, including titles that name no category', () => {
    expect(fitsLookPiece('GEWASSEN GILET MET STIKSELS - FLES | ZARA', 'vest')).toBe(true);
    expect(fitsLookPiece('DRIFT SNEAKER - BROWN | The Couture Club', 'sneakers')).toBe(true);
    expect(fitsLookPiece('Louis Vuitton Silk Tech Monogram Speedy Bandouliere', 'bag')).toBe(true);
    expect(fitsLookPiece('about:blank | monogram cap brown/ecru', 'hat')).toBe(true);
    expect(fitsLookPiece('Tommy Jeans Badge Cardigan', 'cardigan')).toBe(true);
    expect(fitsLookPiece('Gold Round Face Watch', 'watch')).toBe(true);
  });
  it('lets chooseLookMatch skip off-category listings', () => {
    const { match } = chooseLookMatch([product('vest', { title: 'Red utility gilet' }), product('tee', { title: 'Heavyweight white tee' })], 't-shirt');
    expect(match?.id).toBe('tee');
  });
});
