import fs from 'fs';
import path from 'path';

describe('WardrobeControls', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeControls.tsx'), 'utf8');

  it('contains the approved browsing and selection controls', () => {
    expect(source).not.toContain('My Wardrobe');
    expect(source).toContain('Search item, color, brand, or style');
    expect(source).toContain('Select all visible items');
    expect(source).toContain('Open wardrobe filters');
  });

  it('floats Add item over the wardrobe grid instead of the header', () => {
    const screen = fs.readFileSync(path.join(__dirname, '..', '..', 'screens', 'WardrobeScreen.tsx'), 'utf8');
    expect(screen).toContain('accessibilityLabel="Add item"');
    expect(screen).toContain('styles.addFab');
  });

  it('offers only the approved sorts and no styling actions', () => {
    expect(source).toContain("value: 'newest'");
    expect(source).toContain("value: 'oldest'");
    expect(source).toContain("value: 'a-z'");
    expect(source).not.toContain('Most Worn');
    expect(source).not.toContain('Build Look');
    expect(source).not.toContain('Try On');
  });
});
