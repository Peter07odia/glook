import { buildStylistPrefs } from '../buildStylistPrefs';

describe('buildStylistPrefs', () => {
  it('maps onboarding style labels to canonical style ids', () => {
    const prefs = buildStylistPrefs({ styles: ['Smart Casual', 'old money'], recentlyWornIds: [] });
    expect(prefs.preferredStyles).toEqual(['smart casual', 'quiet luxury']);
  });

  it('maps colour names to colour families', () => {
    const prefs = buildStylistPrefs({ favoriteColors: ['navy'], recentlyWornIds: [] });
    expect(prefs.favoriteColors).toEqual(['blue']);
  });

  it('drops unknown values and duplicates', () => {
    const prefs = buildStylistPrefs({
      styles: ['Smart Casual', 'smart-casual', 'zzz not a style'],
      favoriteColors: ['navy', 'blue', 'not a colour'],
      avoidColors: ['navy', 'navy'],
      recentlyWornIds: [],
    });
    expect(prefs.preferredStyles).toEqual(['smart casual']);
    expect(prefs.favoriteColors).toEqual(['blue']);
    expect(prefs.avoidColors).toEqual(['blue']);
  });

  it('handles missing and null fields', () => {
    const prefs = buildStylistPrefs({ styles: null, favoriteColors: null, recentlyWornIds: ['a', 'b'] });
    expect(prefs.preferredStyles).toEqual([]);
    expect(prefs.favoriteColors).toEqual([]);
    expect(prefs.avoidColors).toEqual([]);
    expect([...prefs.recentlyWornIds]).toEqual(['a', 'b']);
  });
});
