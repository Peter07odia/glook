import { FASHION_GUIDE_VERSION, retrieveFashionGuideRules } from '../fashionGuide';

describe('fashion guide', () => {
  it('is versioned and returns hard composition rules for every day', () => {
    const rules = retrieveFashionGuideRules({ dressCode: 'casual' });
    expect(FASHION_GUIDE_VERSION).toMatch(/^\d{4}\.\d+$/);
    expect(rules.some(rule => rule.id === 'composition.core' && rule.classification === 'hard')).toBe(true);
  });

  it('treats outerwear as conditional instead of a required daily slot', () => {
    const mild = retrieveFashionGuideRules({ dressCode: 'business-professional', weather: '22 C sunny' });
    const cold = retrieveFashionGuideRules({ dressCode: 'business-professional', weather: '2 C windy' });

    expect(mild.some(rule => rule.id === 'weather.outerwear-required')).toBe(false);
    expect(cold.some(rule => rule.id === 'weather.outerwear-required')).toBe(true);
    expect(cold.some(rule => rule.id === 'weather.layering-conditional')).toBe(true);
  });
});
