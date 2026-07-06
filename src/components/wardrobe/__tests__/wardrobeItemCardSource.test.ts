import fs from 'fs';
import path from 'path';

describe('WardrobeItemCard', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeItemCard.tsx'), 'utf8');

  it('supports metadata, selection, favorite, and preparation states', () => {
    expect(source).toContain('item.colors[0]');
    expect(source).toContain('item.seasons.slice(0, 1)');
    expect(source).toContain('item.occasions.slice(0, 1)');
    expect(source).toContain('accessibilityState={{ selected }}');
    expect(source).toContain("flatLayStatus === 'failed'");
    expect(source).toContain('onRetryPreparation');
  });

  it('routes presses through selection mode instead of opening details', () => {
    expect(source).toContain("selecting ? onToggleSelection(item.id) : onPress(item)");
    expect(source).toContain('onLongPress={() => onLongPress(item)}');
  });

  it('does not expose a duplicate per-item organization menu', () => {
    expect(source).not.toContain('MoreHorizontal');
    expect(source).not.toContain('onOptionsPress');
    expect(source).not.toContain('Open item organization options');
  });
});
