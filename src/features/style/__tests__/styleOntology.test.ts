import { STYLE_ONTOLOGY, resolveStyleId, getStyleDNA, formatStyleDNAForPrompt } from '../styleOntology';

describe('styleOntology', () => {
  it('covers the 15 onboarding styles by id', () => {
    const ids = STYLE_ONTOLOGY.map(s => s.id);
    expect(ids).toEqual(expect.arrayContaining([
      'casual', 'smart casual', 'streetwear', 'minimalist', 'classic',
      'athleisure', 'professional', 'preppy', 'vintage', 'bohemian',
      'edgy', 'romantic', 'glamorous', 'quiet luxury', 'eclectic',
    ]));
    expect(ids).toHaveLength(15);
  });

  it('resolves canonical id from label and aliases, case-insensitively', () => {
    expect(resolveStyleId('I want a quiet luxury dinner outfit')).toBe('quiet luxury');
    expect(resolveStyleId('something understated luxury')).toBe('quiet luxury'); // alias
    expect(resolveStyleId('Smart Casual please')).toBe('smart casual');
    expect(resolveStyleId('just casual')).toBe('casual');
  });

  it('prefers the more specific multi-word style over a contained single word', () => {
    // "smart casual" must win over "casual"
    expect(resolveStyleId('a smart casual look for the office')).toBe('smart casual');
  });

  it('does not match a style substring inside an unrelated word', () => {
    expect(resolveStyleId('classical music vibes')).toBeNull();
  });

  it('returns null when no style is present', () => {
    expect(resolveStyleId('find me some shoes')).toBeNull();
  });

  it('returns style DNA and a prompt line for a known id', () => {
    const dna = getStyleDNA('quiet luxury');
    expect(dna?.palette).toMatch(/\w+/);
    expect(dna?.commonMistakes).toMatch(/\w+/);
    expect(formatStyleDNAForPrompt('quiet luxury')).toMatch(/quiet luxury/i);
    expect(getStyleDNA('not-a-style')).toBeNull();
    expect(formatStyleDNAForPrompt('not-a-style')).toBeNull();
  });

  it('gives every style a complete DNA and at least one alias', () => {
    STYLE_ONTOLOGY.forEach(s => {
      expect(s.aliases.length).toBeGreaterThan(0);
      expect(s.dna.silhouette).toMatch(/\w+/);
      expect(s.dna.palette).toMatch(/\w+/);
      expect(s.dna.fabrics).toMatch(/\w+/);
      expect(s.dna.footwear).toMatch(/\w+/);
      expect(s.dna.dressCodeRange).toMatch(/\w+/);
      expect(s.dna.commonMistakes).toMatch(/\w+/);
    });
  });
});
