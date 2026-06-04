import {
  augmentSearchQuery,
  buildCatalogGenderTargets,
  buildPersonalizationProfile,
  inferGenderSignalFromText,
  inferSearchResultGenderSignal,
  matchesGenderTarget,
  normalizePersonalizationGender,
  shouldKeepExternalTarget,
} from '../personalization';

describe('personalization helpers', () => {
  it('maps onboarding other to non-binary', () => {
    expect(normalizePersonalizationGender('other')).toBe('non-binary');
  });

  it('builds strict male targeting with men plus unisex catalog access', () => {
    const profile = buildPersonalizationProfile({
      gender: 'male',
      preferredStyles: ['streetwear'],
      preferredBrands: ['Nike'],
    });

    expect(profile.gender).toBe('male');
    expect(profile.strictGenderFiltering).toBe(true);
    expect(profile.queryGenderToken).toBe('men');
    expect(buildCatalogGenderTargets(profile)).toEqual(['male', 'unisex']);
    expect(matchesGenderTarget(profile, 'male')).toBe(true);
    expect(matchesGenderTarget(profile, 'unisex')).toBe(true);
    expect(matchesGenderTarget(profile, 'female')).toBe(false);
    expect(matchesGenderTarget(profile, 'unknown')).toBe(false);
  });

  it('builds strict female targeting with women plus unisex catalog access', () => {
    const profile = buildPersonalizationProfile({ gender: 'female' });

    expect(profile.strictGenderFiltering).toBe(true);
    expect(profile.queryGenderToken).toBe('women');
    expect(buildCatalogGenderTargets(profile)).toEqual(['female', 'unisex']);
    expect(matchesGenderTarget(profile, 'female')).toBe(true);
    expect(matchesGenderTarget(profile, 'male')).toBe(false);
  });

  it('keeps broad discovery for non-binary, prefer-not-to-say, and null genders', () => {
    const nonBinary = buildPersonalizationProfile({ gender: 'non-binary' });
    const preferNotToSay = buildPersonalizationProfile({ gender: 'prefer-not-to-say' });
    const unspecified = buildPersonalizationProfile({ gender: null });

    expect(nonBinary.strictGenderFiltering).toBe(false);
    expect(preferNotToSay.strictGenderFiltering).toBe(false);
    expect(unspecified.strictGenderFiltering).toBe(false);
    expect(buildCatalogGenderTargets(nonBinary)).toBeNull();
    expect(buildCatalogGenderTargets(preferNotToSay)).toBeNull();
    expect(buildCatalogGenderTargets(unspecified)).toBeNull();
    expect(matchesGenderTarget(nonBinary, 'male')).toBe(true);
    expect(matchesGenderTarget(preferNotToSay, 'female')).toBe(true);
    expect(matchesGenderTarget(unspecified, 'unknown')).toBe(true);
  });

  it('appends only the gender token and never style/brand on any surface', () => {
    const maleProfile = buildPersonalizationProfile({
      gender: 'male',
      preferredStyles: ['streetwear'],
      preferredBrands: ['Nike'],
    });

    // Search: gender token added when not already present, suppressed when it is.
    expect(augmentSearchQuery('linen shirt', maleProfile, 'search')).toBe('linen shirt men');
    expect(augmentSearchQuery('women linen shirt', maleProfile, 'search')).toBe('women linen shirt');

    // Browse surfaces (trending/feed/discover) must NOT inject style or brand —
    // that injection collapsed the feed into one brand. Only gender is allowed.
    for (const surface of ['feed', 'trending', 'discover'] as const) {
      const q = augmentSearchQuery('new arrivals', maleProfile, surface);
      expect(q).toBe('new arrivals men');
      expect(q).not.toContain('streetwear');
      expect(q).not.toContain('Nike');
    }

    // Chat search likewise gets gender only.
    const chatQuery = augmentSearchQuery('blazer options', maleProfile, 'chat-search');
    expect(chatQuery).toBe('blazer options men');
    expect(chatQuery).not.toContain('Nike');
    expect(chatQuery).not.toContain('streetwear');
  });

  it('extracts gender signals and filters opposite-target web results', () => {
    const femaleProfile = buildPersonalizationProfile({ gender: 'female' });

    expect(inferGenderSignalFromText('best unisex hoodie')).toBe('unisex');
    expect(inferGenderSignalFromText('mens wool coat')).toBe('male');
    expect(
      inferSearchResultGenderSignal({
        title: 'Women satin midi dress',
        url: 'https://shop.example.com/women/dress',
        siteName: 'Example Shop',
        description: 'Elegant evening option',
      })
    ).toBe('female');

    expect(shouldKeepExternalTarget(femaleProfile, 'female')).toBe(true);
    expect(shouldKeepExternalTarget(femaleProfile, 'unisex')).toBe(true);
    expect(shouldKeepExternalTarget(femaleProfile, 'unknown')).toBe(true);
    expect(shouldKeepExternalTarget(femaleProfile, 'male')).toBe(false);
  });
});
