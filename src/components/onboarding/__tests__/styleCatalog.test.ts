import fs from 'fs';
import path from 'path';

import { onboardingStyles } from '../styleCatalog';
import { STYLE_ONTOLOGY } from '../../../features/style/styleOntology';

describe('onboarding style catalog', () => {
  it('stays in sync with the shared style ontology (id, label, description)', () => {
    expect(onboardingStyles.map((s) => s.id)).toEqual(STYLE_ONTOLOGY.map((s) => s.id));
    expect(onboardingStyles.map((s) => s.label)).toEqual(STYLE_ONTOLOGY.map((s) => s.label));
    expect(onboardingStyles.map((s) => s.description)).toEqual(
      STYLE_ONTOLOGY.map((s) => s.description)
    );
  });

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

  it('VisualJourney renders from the catalog with a virtualized list', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'VisualJourney.tsx'), 'utf8');
    expect(source).toContain("from './styleCatalog'");
    expect(source).toContain('<FlatList');
    expect(source).toContain('initialNumToRender');
    expect(source).not.toContain('allStyleCategories');
  });

  it('SettingsModal derives its style options from the catalog', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'ui', 'SettingsModal.tsx'),
      'utf8'
    );
    expect(source).toContain("from '../onboarding/styleCatalog'");
    expect(source).not.toContain("{ id: 'casual', label: 'Casual' }");
  });
});
