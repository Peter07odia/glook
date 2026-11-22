import fs from 'fs';
import path from 'path';

describe('BrandSelection footer + data loading', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'BrandSelection.tsx'),
    'utf8'
  );

  it('loads brands through the cached getter, not the raw fetch', () => {
    expect(source).toContain('getBrandsCached');
    expect(source).not.toContain('fetchBrands(');
  });

  it('imports the featured list from the service instead of a local copy', () => {
    expect(source).toContain('FEATURED_BRANDS');
    expect(source).toContain("from '../../lib/services/brandsService'");
    expect(source).not.toContain('const FEATURED_BRANDS');
  });

  it('renders a removable chip strip for selected brands', () => {
    expect(source).toContain('showSelected');
    expect(source).toContain('chipRow');
    expect(source).toContain('accessibilityLabel={`Remove ${name}`}');
  });

  it('makes the whole submit button tappable, not just its label', () => {
    expect(source).toContain('testID="brand-selection-submit"');
    expect(source).not.toContain('onPress={() => canContinue && onBrandsSelect');
  });

  it('starts expanded only when initial selections exist', () => {
    expect(source).toContain(
      'useState<boolean>((initialSelectedBrands ?? []).length > 0)'
    );
  });

  it('OnboardingFlow prefetches brands at mount so step 4 opens instantly', () => {
    const flowSource = fs.readFileSync(
      path.join(__dirname, '..', 'OnboardingFlow.tsx'),
      'utf8'
    );
    expect(flowSource).toContain('prefetchBrands');
    expect(flowSource).toContain("from '../../lib/services/brandsService'");
  });
});
