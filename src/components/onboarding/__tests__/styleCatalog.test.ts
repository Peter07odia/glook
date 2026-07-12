import { onboardingStyles } from '../styleCatalog';

describe('onboarding style catalog', () => {
  it('contains the 15 styles in most-common-first order', () => {
    expect(onboardingStyles.map((style) => style.id)).toEqual([
      'casual',
      'smart casual',
      'streetwear',
      'minimalist',
      'classic',
      'athleisure',
      'professional',
      'preppy',
      'vintage',
      'bohemian',
      'edgy',
      'romantic',
      'glamorous',
      'quiet luxury',
      'eclectic',
    ]);
  });

  it('uses lowercase space-separated tokens so search queries read naturally', () => {
    for (const style of onboardingStyles) {
      expect(style.id).not.toContain('-');
      expect(style.id).toBe(style.id.toLowerCase());
      expect(style.id.trim()).toBe(style.id);
    }
  });

  it('has a label, description, and both gender images for every style', () => {
    for (const style of onboardingStyles) {
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.description.length).toBeGreaterThan(0);
      expect(style.maleImage).toBeDefined();
      expect(style.femaleImage).toBeDefined();
    }
  });
});
