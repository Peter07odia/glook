import { selectCleanupCandidates } from '../wardrobeCleanupService';

const item = (overrides: Record<string, any>) => ({
  id: 'id-1',
  name: 'Black Crew Neck Tee',
  image_url: 'https://img/x.jpg',
  category_type: 'tops',
  gender_target: 'female',
  style_attributes: { categorization: { status: 'complete' } },
  ...overrides,
});

describe('selectCleanupCandidates', () => {
  it('picks junk-named items', () => {
    const items = [item({ id: 'a', name: 'IMG_7243-BAD168E0-6E15' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items missing a category', () => {
    const items = [item({ id: 'a', category_type: undefined }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items with unknown gender', () => {
    const items = [item({ id: 'a', gender_target: 'unknown' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('skips items with no image (vision needs one)', () => {
    const items = [item({ id: 'a', name: 'IMG_1', image_url: '', flat_lay_url: undefined })];
    expect(selectCleanupCandidates(items as any)).toEqual([]);
  });

  it('caps the batch at the provided limit', () => {
    const items = Array.from({ length: 40 }, (_, i) => item({ id: `a${i}`, gender_target: 'unknown' }));
    expect(selectCleanupCandidates(items as any, 30)).toHaveLength(30);
  });
});
