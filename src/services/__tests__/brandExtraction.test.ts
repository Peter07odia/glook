import { extractBrandFromText } from '../brandExtraction';

describe('extractBrandFromText', () => {
  it('finds a known brand at the start of the name', () => {
    expect(extractBrandFromText("Zara Women's Belted Midi Dress")).toBe('Zara');
  });

  it('finds a known multi-word brand anywhere in the name', () => {
    expect(extractBrandFromText('Belted Midi Dress by Saint Laurent')).toBe('Saint Laurent');
  });

  it('finds Fashion Nova in a saved product title', () => {
    expect(extractBrandFromText('Fashion Nova Anaya Sleeveless High Neck Mini Dress')).toBe('Fashion Nova');
  });

  it('is case-insensitive but returns canonical casing', () => {
    expect(extractBrandFromText('NIKE Air Max 90')).toBe('Nike');
    expect(extractBrandFromText('skims cotton rib tank')).toBe('SKIMS');
  });

  it('falls back to the name when not found there, then the description', () => {
    expect(extractBrandFromText('Belted Midi Dress', 'A taupe knit dress from Zara, midi length.')).toBe('Zara');
  });

  it('does not treat gender/garment words as brands', () => {
    expect(extractBrandFromText("Women's High-Rise Ponte Pants")).toBeNull();
    expect(extractBrandFromText('Black Crew Neck Tee')).toBeNull();
  });

  it('returns null when no brand is detectable', () => {
    expect(extractBrandFromText('Taupe Midi Dress')).toBeNull();
    expect(extractBrandFromText('')).toBeNull();
  });

  it('matches whole words only (no substring false positives)', () => {
    // "cosy" must not match the brand "COS"
    expect(extractBrandFromText('Cosy oversized knit')).toBeNull();
  });
});
