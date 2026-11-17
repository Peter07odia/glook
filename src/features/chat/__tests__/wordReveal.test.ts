import { revealDurationMs, revealFrame, sharedPrefixUnits, tokenizeForReveal, FADE_UNITS } from '../wordReveal';

describe('tokenizeForReveal', () => {
  it('splits text into words (keeping their spaces) and keeps a chip whole', () => {
    const units = tokenizeForReveal('Try your [w:Navy Blazer] tonight.');
    expect(units.map(u => (u.type === 'chip' ? `<${u.chip.name}>` : u.text))).toEqual(['Try ', 'your ', '<Navy Blazer>', ' tonight.']);
  });

  it('keeps line breaks with the word before them', () => {
    const units = tokenizeForReveal('Hi there.\n\nNext line');
    expect(units.map(u => (u.type === 'text' ? u.text : ''))).toEqual(['Hi ', 'there.\n\n', 'Next ', 'line']);
  });
});

describe('revealFrame', () => {
  const units = tokenizeForReveal('one two three four five six');

  it('shows nothing at step 0 and the newest words faded while revealing', () => {
    expect(revealFrame(units, 0).visible).toHaveLength(0);
    const mid = revealFrame(units, 4);
    expect(mid.visible.map(v => v.unit.type === 'text' && v.unit.text)).toEqual(['one ', 'two ', 'three ', 'four ']);
    // Oldest of the shown words is solid; the newest is the most faded.
    expect(mid.visible[0].fade).toBe(0);
    expect(mid.visible[3].fade).toBeGreaterThan(mid.visible[2].fade);
    expect(mid.visible.filter(v => v.fade > 0)).toHaveLength(FADE_UNITS);
    expect(mid.done).toBe(false);
  });

  it('lets the last words settle before it is done', () => {
    const atEnd = revealFrame(units, units.length);
    expect(atEnd.visible).toHaveLength(units.length);
    expect(atEnd.done).toBe(false);
    const settled = revealFrame(units, units.length + FADE_UNITS);
    expect(settled.visible.every(v => v.fade === 0)).toBe(true);
    expect(settled.done).toBe(true);
  });
});

describe('revealDurationMs', () => {
  it('is quick for short replies and capped for long ones', () => {
    expect(revealDurationMs(4)).toBeGreaterThanOrEqual(300);
    expect(revealDurationMs(4)).toBeLessThan(700);
    expect(revealDurationMs(400)).toBeLessThanOrEqual(2200);
  });
});

describe('sharedPrefixUnits', () => {
  it('continues from the words two texts share, so an edit only reveals what is new', () => {
    const before = tokenizeForReveal('Here is your look');
    const after = tokenizeForReveal('Here is your look for Tuesday.');
    expect(sharedPrefixUnits(before, after)).toBe(4);
    expect(sharedPrefixUnits(tokenizeForReveal('Checking your wardrobe…'), after)).toBe(0);
  });
});
