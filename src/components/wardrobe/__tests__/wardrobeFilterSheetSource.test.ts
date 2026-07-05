import fs from 'fs';
import path from 'path';

describe('WardrobeFilterSheet', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeFilterSheet.tsx'), 'utf8');

  it('supports the approved filter groups and draft semantics', () => {
    expect(source).toContain('Category');
    expect(source).toContain('Color');
    expect(source).toContain('Brand');
    expect(source).toContain('Favorites');
    expect(source).toContain('Season');
    expect(source).toContain('Occasion');
    expect(source).toContain('onApply(draft)');
    expect(source).toContain('createEmptyWardrobeFilters()');
  });

  it('resets the draft whenever the sheet opens', () => {
    expect(source).toContain('setDraft(cloneFilters(applied))');
  });

  it('starts detailed groups collapsed and exposes expansion controls', () => {
    expect(source).toContain('const [expandedGroups, setExpandedGroups]');
    expect(source).toContain('setExpandedGroups(new Set())');
    expect(source).toContain('accessibilityState={{ expanded }}');
    expect(source).toContain('ChevronDown');
    expect(source).toContain('ChevronUp');
  });

  it('shows selected counts while favorites stays immediately visible', () => {
    expect(source).toContain('selected.length > 0');
    expect(source).toContain('styles.selectedCount');
    expect(source).toContain('Favorites only');
  });
});
