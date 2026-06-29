import fs from 'fs';
import path from 'path';

describe('Settings preferences onboarding screens', () => {
  it('uses the real onboarding preference screens inside Settings', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'SettingsModal.tsx'), 'utf8');

    expect(source).toContain("import GenderSelection from '../onboarding/GenderSelection'");
    expect(source).toContain("import SizeSelection from '../onboarding/SizeSelection'");
    expect(source).toContain("import VisualJourney from '../onboarding/VisualJourney'");
    expect(source).toContain("import BrandSelection from '../onboarding/BrandSelection'");
    expect(source).toContain('<GenderSelection');
    expect(source).toContain('<SizeSelection');
    expect(source).toContain('<VisualJourney');
    expect(source).toContain('<BrandSelection');
    expect(source).toContain('renderOnboardingPreferenceScreen');
    expect(source).toContain('submitLabel="Save"');
    expect(source).toContain('autoSubmitOnSelect={false}');
  });
});
