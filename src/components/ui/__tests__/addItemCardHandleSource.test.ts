import fs from 'fs';
import path from 'path';

describe('AddItemCard imperative API', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'AddItemCard.tsx'), 'utf8');

  it('exposes the existing picker flow to a header action', () => {
    expect(source).toContain('openPicker: () => void');
    expect(source).toContain('openPicker: handleAddItemPress');
  });
});
