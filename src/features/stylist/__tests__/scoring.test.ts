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
  // Baseline: 50 + bridge 15 (shoes repeat the black) + palette 8 + tonal statement 8 + dressiness 10.
  it('scores the neutral, solid, same-formality baseline at 91', () => {
    expect(score(base()).score).toBe(91);
  });

  it('one accent colour keeps the palette bonus but is no longer tonal', () => {
    const o = outfit(item('top', 'tops', { colorFamily: 'red', isNeutral: false }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o);
    expect(r.score).toBe(91 - 8);
    expect(r.notes).toContain('red against black');
  });

  it('accents that nothing repeats lose the bridge', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false }),
      item('s', 'footwear'),
    );
    expect(score(o).score).toBe(50 - 10 + 8 + 10);
  });

  it('a bag that repeats an accent bridges the look', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false }),
      item('s', 'footwear', { colorFamily: 'green', isNeutral: false }),
    );
    expect(score(o).score).toBe(58);
    const withBag: Outfit = { ...o, accessories: [item('bag', 'accessories', { colorFamily: 'red', isNeutral: false }, { isBag: true })] };
    const r = score(withBag);
    expect(r.score).toBe(58 + 25);
    expect(r.notes[0]).toBe('the bag repeats the red of the top');
  });

  it('a single-colour look is tonal', () => {
    const o = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false }),
      item('b', 'bottoms', { colorFamily: 'red', isNeutral: false }),
      item('s', 'footwear', { colorFamily: 'red', isNeutral: false }),
    );
    const r = score(o);
    expect(r.score).toBe(91);
    expect(r.notes).toContain('a tonal red palette');
  });

  it('one bold pattern is the focal point; two compete', () => {
    const one = outfit(item('top', 'tops', { patternScale: 'bold' }), item('b', 'bottoms'), item('s', 'footwear'));
    // +4: one print against solids.
    expect(score(one).score).toBe(95);
    expect(score(one).notes).toContain('one print against solids');
    expect(score(one).notes).toContain('one focal point, the top');
    const two = outfit(
      item('top', 'tops', { patternScale: 'bold' }),
      item('b', 'bottoms', { patternScale: 'bold' }),
      item('s', 'footwear'),
    );
    expect(score(two).score).toBe(91 - 8 - 12);
  });

  it('formality spread of 1 gives +5 instead of +10', () => {
    const o = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', { formality: 4 }));
    expect(score(o).score).toBe(86);
  });

  it('formality spread above 1 gives nothing', () => {
    const o = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', { formality: 5 }));
    expect(score(o).score).toBe(81);
  });

  it('shares a preferred style: +10 (case-insensitive)', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['classic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, {}, { preferredStyles: ['Classic'] });
    expect(r.score).toBe(101);
    expect(r.notes).toContain('matches your style');
  });

  it('elegant look needs classic, glamorous or quiet luxury', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['glamorous'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, { look: 'Elegant dinner' });
    expect(r.score).toBe(101);
    expect(r.notes).toContain('fits the elegant look');
    expect(score(base(), { look: 'Elegant dinner' }).score).toBe(91);
  });

  it('romantic, casual look need their styles', () => {
    const rom = outfit(item('top', 'tops', {}, { styles: ['romantic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(rom, { look: 'romantic' }).score).toBe(101);
    const cas = outfit(item('top', 'tops', {}, { styles: ['casual'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(cas, { look: 'casual' }).score).toBe(101);
    expect(score(base(), { look: 'casual' }).score).toBe(91);
  });

  it('sexy look needs glamorous or a low coverage item', () => {
    const low = outfit(item('top', 'tops', { coverage: 'low' }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(low, { look: 'sexy' }).score).toBe(101);
    const glam = outfit(item('top', 'tops', {}, { styles: ['glamorous'] }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(glam, { look: 'sexy' }).score).toBe(101);
    expect(score(base(), { look: 'sexy' }).score).toBe(91);
  });

  it('statement look needs a statement item', () => {
    const o = outfit(item('top', 'tops', { statement: true }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(o, { look: 'statement' }).score).toBe(101);
    expect(score(base(), { look: 'statement' }).score).toBe(91);
  });

  it('minimal look needs all solid and at most one non-neutral family', () => {
    expect(score(base(), { look: 'minimal' }).score).toBe(101);
    const bold = outfit(item('top', 'tops', { patternScale: 'bold' }), item('b', 'bottoms'), item('s', 'footwear'));
    expect(score(bold, { look: 'minimal' }).score).toBe(95);
  });

  it('unrecognised or unset look gives no bonus', () => {
    expect(score(base(), { look: 'cosmic' }).score).toBe(91);
    expect(score(base()).score).toBe(91);
  });

  it('favourite colour present: +5 once', () => {
    const r = score(base(), {}, { favoriteColors: ['black'] });
    expect(r.score).toBe(96);
    expect(r.notes).toContain('uses a colour you like');
  });

  it('avoided colour present: -20 once', () => {
    const r = score(base(), {}, { avoidColors: ['black'] });
    expect(r.score).toBe(71);
    expect(r.notes).not.toContain('uses a colour you avoid');
  });

  it('recently worn: -8 per core item, not footwear', () => {
    expect(score(base(), {}, { recentlyWornIds: new Set(['top']) }).score).toBe(83);
    expect(score(base(), {}, { recentlyWornIds: new Set(['top', 'bottom']) }).score).toBe(75);
    const r = score(base(), {}, { recentlyWornIds: new Set(['shoes']) });
    expect(r.score).toBe(91);
  });

  it('comfortFirst with heels: -15', () => {
    const heels = outfit(item('top', 'tops'), item('b', 'bottoms'), item('s', 'footwear', {}, { isHeel: true }));
    expect(score(heels, { comfortFirst: true }).score).toBe(76);
    expect(score(heels).score).toBe(91);
    expect(score(base(), { comfortFirst: true }).score).toBe(91);
  });

  it('is not clamped, so a stronger look always ranks higher', () => {
    const top = item('top', 'tops', {}, { styles: ['classic'] });
    const high = score(outfit(top, item('b', 'bottoms'), item('s', 'footwear')), { look: 'elegant' }, {
      preferredStyles: ['classic'],
      favoriteColors: ['black'],
    });
    expect(high.score).toBe(116);
    const bad = outfit(
      item('top', 'tops', { colorFamily: 'red', isNeutral: false, patternScale: 'bold', formality: 1 }),
      item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false, patternScale: 'bold', formality: 3 }),
      item('s', 'footwear', { colorFamily: 'green', isNeutral: false, formality: 5 }, { isHeel: true }),
    );
    const low = score(bad, { comfortFirst: true }, {
      avoidColors: ['red', 'blue', 'green'],
      recentlyWornIds: new Set(['top', 'b']),
    });
    expect(low.score).toBe(50 + 8 - 12 - 10 - 20 - 16 - 15);
  });

  it('orders notes most specific first; the rationale uses the first two', () => {
    const o = outfit(item('top', 'tops', {}, { styles: ['classic'] }), item('b', 'bottoms'), item('s', 'footwear'));
    const r = score(o, { look: 'elegant' }, { preferredStyles: ['classic'], favoriteColors: ['black'] });
    expect(r.notes).toEqual([
      'fits the elegant look',
      'matches your style',
      'the s repeats the black of the top',
      'a quiet tonal look',
      'a tonal black palette',
      'uses a colour you like',
      'consistent dressiness',
    ]);
    const plain = score(base());
    expect(plain.notes.slice(0, 2)).toEqual(['the shoes repeat the black of the top', 'a quiet tonal look']);
  });

  it('adds no note for penalty criteria', () => {
    const bad: Outfit = {
      ...outfit(
        item('top', 'tops', { colorFamily: 'red', isNeutral: false, patternScale: 'bold', formality: 1 }),
        item('b', 'bottoms', { colorFamily: 'blue', isNeutral: false, patternScale: 'bold', formality: 3 }),
        item('s', 'footwear', { colorFamily: 'green', isNeutral: false, formality: 5 }, { isHeel: true }),
      ),
      accessories: [item('bag', 'accessories', { colorFamily: 'yellow', isNeutral: false }, { isBag: true })],
    };
    const r = score(bad, { comfortFirst: true }, { avoidColors: ['red'], recentlyWornIds: new Set(['top']) });
    expect(r.notes).toEqual([]);
  });
});
