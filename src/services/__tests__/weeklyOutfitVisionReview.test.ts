import { visionAnalysisService } from '../visionAnalysisService';

describe('weekly outfit visual review', () => {
  it('uses metadata-only fallback when garment images are unavailable', async () => {
    await expect(visionAnalysisService.reviewOutfitItems([
      { id: 'top', name: 'Top', source: 'wardrobe', wardrobeItemId: 'top', category: 'tops' },
      { id: 'bottom', name: 'Bottom', source: 'wardrobe', wardrobeItemId: 'bottom', category: 'bottoms' },
      { id: 'shoe', name: 'Shoes', source: 'wardrobe', wardrobeItemId: 'shoe', category: 'footwear' },
    ], 'business casual')).resolves.toMatchObject({
      accepted: true,
      issues: ['metadata_only_review'],
    });
  });
});
