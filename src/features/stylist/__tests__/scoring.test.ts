import { scoreOutfit, type StylistPrefs } from '../engine/scoring';
import type { EngineItem, Outfit } from '../engine/engineItem';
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

const item = (
  id: string,
  category: WardrobeCategory,
  attrs: Partial<StylistAttributes> = {},
  extra: Partial<EngineItem> = {},
): EngineItem => ({
  id,
  name: id,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
  ...extra,
});

const REQ: DayRequirement = {
  date: '2026-11-16',
  formality: [1, 5],
  warmth: [1, 5],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Test',
};

const PREFS: StylistPrefs = {
  preferredStyles: [],
  favoriteColors: [],
  avoidColors: [],
  recentlyWornIds: new Set(),
};

const outfit = (top: EngineItem, bottom: EngineItem, shoes: EngineItem): Outfit => ({
  core: [top, bottom],
  footwear: shoes,
  accessories: [],
});

const base = (): Outfit =>
  outfit(item('top', 'tops'), item('bottom', 'bottoms'), item('shoes', 'footwear'));

const score = (o: Outfit, req: Partial<DayRequirement> = {}, prefs: Partial<StylistPrefs> = {}) =>
  scoreOutfit(o, { ...REQ, ...req }, { ...PREFS, ...prefs });

describe('scoreOutfit', () => {
  it('scores the neutral, solid, same-formality baseline at 90', () => {
    expect(score(base()).score).toBe(90);
  });

  it('one accent colour keeps the colour bonus', () => {
    const o = outfit(item('top', 'tops', { colorFamily: 'red', isNeutral: false }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o);
    expect(r.score).toBe(90);
    expect(r.notes).toContain('one accent colour against neutrals');
  });

  it('two non-neutral families give +8 instead of +20', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false }),
      item('s', 'footwear'),
    );
    expect(score(o).score).toBe(90 - 20 + 8);
  });

  it('three or more non-neutral families give -15', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false }),
      item('s', 'footwear', { colorFamily: 'green', isNeutral: false }),
    );
    expect(score(o).score).toBe(90 - 20 - 15);
  });

  it('counts distinct families, not items', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'red', isNeutral: false }),
      item('s', 'footwear', { colorFamily: 'red', isNeutral: false }),
    );
    expect(score(o).score).toBe(90);
  });

  it('one bold pattern keeps +10; two or more give -15', () => {
    const one = outfit(item('top', 'tops', { patternScale: 'bold' }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(one).score).toBe(90);
    const two = outfit(
      item('top', 'tops', { patternScale: 'bold' }),
      item('b', 'bottoms', { patternScale: 'bold' }),
      item('s', 'footwear'),
    );
    expect(score(two).score).toBe(90 - 10 - 15);
  });

  it('formality spread of 1 gives +5 instead of +10', () => {
    const o = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', { formality: 4 }));
    const r = score(o);
    expect(r.score).toBe(85);
  });

  it('formality spread above 1 gives nothing', () => {
    const o = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', { formality: 5 }));
    expect(score(o).score).toBe(80);
  });

  it('shares a preferred style: +10 (case-insensitive)', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['classic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, {}, { preferredStyles: ['Classic'] });
    expect(r.score).toBe(100);
    expect(r.notes).toContain('matches your style');
  });

  it('elegant look needs classic, glamorous or quiet luxury', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['glamorous'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, { look: 'Elegant dinner' });
    expect(r.score).toBe(100);
    expect(r.notes).toContain('fits the elegant look');
    expect(score(base(), { look: 'Elegant dinner' }).score).toBe(90);
  });

  it('romantic, casual look need their styles', () => {
    const rom = outfit(item('top', 'tops', {}, { styles: ['romantic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(rom, { look: 'romantic' }).score).toBe(100);
    const cas = outfit(item('top', 'tops', {}, { styles: ['casual'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(cas, { look: 'casual' }).score).toBe(100);
    expect(score(base(), { look: 'casual' }).score).toBe(90);
  });

  it('sexy look needs glamorous or a low coverage item', () => {
    const low = outfit(item('top', 'tops', { coverage: 'low' }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(low, { look: 'sexy' }).score).toBe(100);
    const glam = outfit(item('top', 'tops', {}, { styles: ['glamorous'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(glam, { look: 'sexy' }).score).toBe(100);
    expect(score(base(), { look: 'sexy' }).score).toBe(90);
  });

  it('statement look needs a statement item', () => {
    const o = outfit(item('top', 'tops', { statement: true }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(o, { look: 'statement' }).score).toBe(100);
    expect(score(base(), { look: 'statement' }).score).toBe(90);
  });

  it('minimal look needs all solid and at most one non-neutral family', () => {
    expect(score(base(), { look: 'minimal' }).score).toBe(100);
    const bold = outfit(item('top', 'tops', { patternScale: 'bold' }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(bold, { look: 'minimal' }).score).toBe(90);
  });

  it('unrecognised or unset look gives no bonus', () => {
    expect(score(base(), { look: 'cosmic' }).score).toBe(90);
    expect(score(base()).score).toBe(90);
  });

  it('favourite colour present: +5 once', () => {
    const r = score(base(), {}, { favoriteColors: ['black'] });
    expect(r.score).toBe(95);
    expect(r.notes).toContain('uses a colour you like');
  });

  it('avoided colour present: -20 once', () => {
    const r = score(base(), {}, { avoidColors: ['black'] });
    expect(r.score).toBe(70);
    expect(r.notes).not.toContain('uses a colour you avoid');
  });

  it('recently worn: -8 per core item, not footwear', () => {
    expect(score(base(), {}, { recentlyWornIds: new Set(['top']) }).score).toBe(82);
    expect(score(base(), {}, { recentlyWornIds: new Set(['top', 'bottom']) }).score).toBe(74);
    const r = score(base(), {}, { recentlyWornIds: new Set(['shoes']) });
    expect(r.score).toBe(90);
  });

  it('comfortFirst with heels: -15', () => {
    const heels = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', {}, { isHeel: true }));
    expect(score(heels, { comfortFirst: true }).score).toBe(75);
    expect(score(heels).score).toBe(90);
    expect(score(base(), { comfortFirst: true }).score).toBe(90);
  });

  it('ignores outerwear and accessories', () => {
    const o: Outfit = {
      ...base(),
      outerwear: item('coat', 'outerwear', { colorFamily: 'red', isNeutral: false, patternScale: 'bold' }),
      accessories: [item('bag', 'accessories', { colorFamily: 'green', isNeutral: false })],
    };
    expect(score(o).score).toBe(90);
  });

  it('clamps to 100 and 0', () => {
    const top = item('top', 'tops', {}, { styles: ['classic'] });
    const high = score(outfit(top, item('b', 'bottoms'), item('s', 'footwear')), { look: 'elegant' }, {
      preferredStyles: ['classic'],
      favoriteColors: ['black'],
    });
    expect(high.score).toBe(100);
    const bad = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false, patternScale: 'bold', formality: 1 }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false, patternScale: 'bold', formality: 3 }),
      item('s', 'footwear', { colorFamily: 'green', isNeutral: false, formality: 5 }, { isHeel: true }),
    );
    const low = score(bad, { comfortFirst: true }, {
      avoidColors: ['red', 'blue', 'green'],
      recentlyWornIds: new Set(['top', 'b']),
    });
    expect(low.score).toBe(0);
  });

  it('orders notes most specific first and keeps only the first two for the rationale', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['classic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, { look: 'elegant' }, { preferredStyles: ['classic'], favoriteColors: ['black'] });
    expect(r.notes).toEqual([
      'fits the elegant look',
      'matches your style',
      'uses a colour you like',
      'neutral palette',
      'consistent dressiness',
      'clean solid palette',
    ]);
    expect(r.notes.slice(0, 2)).toEqual(['fits the elegant look', 'matches your style']);
  });

  it('adds no note for penalty criteria', () => {
    const bad = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false, patternScale: 'bold', formality: 1 }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false, patternScale: 'bold', formality: 3 }),
      item('s', 'footwear', { colorFamily: 'green', isNeutral: false, formality: 5 }, { isHeel: true }),
    );
    const r = score(bad, { comfortFirst: true }, { avoidColors: ['red'], recentlyWornIds: new Set(['top']) });
    expect(r.notes).toEqual([]);
  });
});
