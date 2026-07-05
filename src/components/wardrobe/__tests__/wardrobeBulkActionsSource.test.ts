import fs from 'fs';
import path from 'path';

describe('WardrobeBulkActions', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeBulkActions.tsx'), 'utf8');

  it('contains only administrative actions', () => {
    expect(source).toContain('Move Category');
    expect(source).toContain('Favorite');
    expect(source).toContain('Unfavorite');
    expect(source).toContain('Delete');
    expect(source).not.toContain('Build Look');
    expect(source).not.toContain('Try On');
  });

  it('confirms deletion with the selection count', () => {
    expect(source).toContain('selectedCount');
    expect(source).toContain('Remove ${selectedCount}');
    expect(source).toContain('shared catalog item will remain intact');
  });
});
