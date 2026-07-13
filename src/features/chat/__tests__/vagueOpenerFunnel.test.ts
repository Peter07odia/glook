import {
  isVagueStylingMessage,
  isAgreement,
  nextFunnelPrompt,
} from '../vagueOpenerFunnel';

describe('isVagueStylingMessage', () => {
  it('flags no-direction openers', () => {
    ['not sure', 'Not sure yet', 'something new', 'surprise me', 'i dont know', 'idk', 'anything', 'you decide']
      .forEach(t => expect(isVagueStylingMessage(t)).toBe(true));
  });

  it('does not flag messages that carry a real direction', () => {
    ['casual outfit for work', 'something for a wedding', 'quiet luxury dinner look', 'find me black jeans', 'streetwear vibe']
      .forEach(t => expect(isVagueStylingMessage(t)).toBe(false));
  });

  it('does not flag a bare greeting (handled separately)', () => {
    expect(isVagueStylingMessage('hi')).toBe(false);
  });
});

describe('isAgreement', () => {
  it('recognizes acceptance of a proposed direction', () => {
    ['okay', 'ok', 'yes', 'yeah', 'sure', 'sounds good', 'that one', 'yep', 'perfect']
      .forEach(t => expect(isAgreement(t)).toBe(true));
  });

  it('does not treat a fresh vague opener as agreement', () => {
    expect(isAgreement('not sure')).toBe(false);
    expect(isAgreement('no')).toBe(false);
  });
});

describe('nextFunnelPrompt', () => {
  it('asks an occasion question on the first vague turn', () => {
    const p = nextFunnelPrompt(0);
    expect(p).toMatch(/\?$/);
    expect(p.toLowerCase()).toMatch(/casual|occasion|everyday/);
  });

  it('narrows on the second vague turn (different question)', () => {
    expect(nextFunnelPrompt(1)).not.toBe(nextFunnelPrompt(0));
    expect(nextFunnelPrompt(1)).toMatch(/\?$/);
  });

  it('returns null once the funnel is exhausted (hand off to delivery)', () => {
    expect(nextFunnelPrompt(2)).toBeNull();
  });
});
