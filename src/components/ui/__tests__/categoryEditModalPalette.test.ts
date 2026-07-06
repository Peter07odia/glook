import fs from 'fs';
import path from 'path';

describe('CategoryEditModal brand palette', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'CategoryEditModal.tsx'), 'utf8');

  it('uses shared black and silver selection states', () => {
    expect(source).toContain("import { wardrobePalette } from '../../constants/wardrobePalette'");
    expect(source).toContain('backgroundColor: wardrobePalette.surfaceMuted');
    expect(source).toContain('borderColor: wardrobePalette.ink');
    expect(source).toContain('backgroundColor: wardrobePalette.ink');
    expect(source).toContain('backgroundColor: wardrobePalette.silver');
  });

  it.each(['#FF6B9D', '#FFF1F7', '#DBEAFE', '#1E40AF'])('removes %s', value => {
    expect(source).not.toContain(value);
  });
});
