import { getIntroSignalCopy } from '../entryBrand';

describe('getIntroSignalCopy', () => {
  it('returns generic copy when no signal is provided', () => {
    const copy = getIntroSignalCopy();

    expect(copy.label).toBe('Intentional');
    expect(copy.onboardingSubtitle).toContain('A few quick choices');
    expect(copy.welcomeTitle).toBe('Your Glook profile is ready.');
  });

  it('returns sharp-specific copy without persisting profile data concerns', () => {
    const copy = getIntroSignalCopy('sharp');

    expect(copy.label).toBe('Sharp');
    expect(copy.bridgeEyebrow).toBe('Chosen lane: Sharp');
    expect(copy.onboardingSubtitle).toContain('precise');
    expect(copy.welcomeTitle).toContain('sharper line');
  });

  it('returns experimental-specific copy for the welcome bridge', () => {
    const copy = getIntroSignalCopy('experimental');

    expect(copy.label).toBe('Experimental');
    expect(copy.bridgeTitle).toContain('creative');
    expect(copy.welcomeSubtitle).toContain('contrast');
  });
});
