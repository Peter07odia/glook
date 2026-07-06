import fs from 'fs';
import path from 'path';

const files = [
  path.join(__dirname, '..', '..', 'screens', 'WardrobeScreen.tsx'),
  path.join(__dirname, '..', '..', 'ui', 'CategoryEditModal.tsx'),
  path.join(__dirname, '..', 'WardrobeControls.tsx'),
  path.join(__dirname, '..', 'WardrobeFilterSheet.tsx'),
  path.join(__dirname, '..', 'WardrobeItemCard.tsx'),
  path.join(__dirname, '..', 'WardrobeBulkActions.tsx'),
  path.join(__dirname, '..', 'WardrobeAddFlow.tsx'),
];

describe('active Wardrobe brand palette', () => {
  it.each(files)('%s imports the shared palette', file => {
    expect(fs.readFileSync(file, 'utf8')).toContain('wardrobePalette');
  });

  it.each(files)('%s contains no component-local hex colors', file => {
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it.each(files)('%s contains no component-local rgb colors', file => {
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/rgba?\(/);
  });
});
