import { buildOwnershipDirective } from '../fashionContextDirective';

describe('buildOwnershipDirective', () => {
  it('chat mode is wardrobe-first then suggest gaps', () => {
    const d = buildOwnershipDirective('chat');
    expect(d).toMatch(/owned/i);
    expect(d).toMatch(/suggest/i);
    expect(d).toContain('[w:');
    expect(d).toContain('[s:');
  });

  it('planner mode is owned-only and does not invite suggestions', () => {
    const d = buildOwnershipDirective('planner');
    expect(d).toMatch(/only/i);
    expect(d).toMatch(/owned|wardrobe/i);
    expect(d).not.toContain('[s:');
  });
});
