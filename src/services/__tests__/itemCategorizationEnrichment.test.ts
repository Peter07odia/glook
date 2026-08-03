jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../visionAnalysisService', () => ({
  visionAnalysisService: { analyzeFashionItem: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { itemCategorizationService } from '../itemCategorizationService';
import { visionAnalysisService } from '../visionAnalysisService';

const denimAnalysis = {
  category: 'outerwear' as const,
  subCategory: 'denim trucker jacket',
  photoStyle: 'flat_lay' as const,
  photoStyleConfidence: 0.98,
  colors: { primary: 'light blue', colorFamily: 'cool' as const },
  styles: ['casual' as const],
  materials: ['denim'],
  patterns: ['solid'],
  occasions: ['casual' as const],
  description: 'A light-wash denim trucker jacket with an oversized fit, point collar, button front, four pockets, and adjustable cuffs.',
  confidence: 0.96,
  brandHints: ["Rolla's"],
  brandConfidence: 0.94,
  brandEvidence: 'label' as const,
  fitType: 'oversized',
  genderTarget: 'unisex' as const,
  seasons: ['spring' as const, 'fall' as const],
};

describe('item categorization wardrobe enrichment', () => {
  let updatePayload: Record<string, any> | null;

  beforeEach(() => {
    jest.clearAllMocks();
    updatePayload = null;
    (supabase.from as jest.Mock).mockReturnValue({
      update: jest.fn((payload: Record<string, any>) => {
        updatePayload = payload;
        return { eq: jest.fn().mockResolvedValue({ error: null }) };
      }),
    });
  });

  it('persists a specific name, description, and confidently visible brand', async () => {
    (visionAnalysisService.analyzeFashionItem as jest.Mock).mockResolvedValue({
      success: true,
      result: denimAnalysis,
    });

    await itemCategorizationService.categorizeAndUpdateFashionItem(
      'fashion-item-1',
      'https://storage/jacket.jpg',
      {
        existingStyleAttributes: { source_type: 'user_upload' },
        skipCategoryLookup: true,
        renameIfJunk: { currentName: 'Fashion Item' },
      },
    );

    expect(updatePayload).toMatchObject({
      name: "Light Blue Rolla's Oversized Denim Trucker Jacket",
      description: denimAnalysis.description,
      gender_target: 'unisex',
      style_attributes: {
        brand: "Rolla's",
        ai_analysis: denimAnalysis,
        categorization: {
          brandHints: ["Rolla's"],
          brandConfidence: 0.94,
          brandEvidence: 'label',
          description: denimAnalysis.description,
        },
      },
    });
  });

  it('does not persist or add a brand when the model lacks visible evidence', async () => {
    (visionAnalysisService.analyzeFashionItem as jest.Mock).mockResolvedValue({
      success: true,
      result: {
        ...denimAnalysis,
        brandHints: ["Levi's"],
        brandConfidence: 0.98,
        brandEvidence: 'none',
      },
    });

    await itemCategorizationService.categorizeAndUpdateFashionItem(
      'fashion-item-2',
      'https://storage/jacket.jpg',
      {
        existingStyleAttributes: { source_type: 'user_upload' },
        skipCategoryLookup: true,
        renameIfJunk: { currentName: 'Uploaded Fashion Item' },
      },
    );

    expect(updatePayload?.name).toBe('Light Blue Oversized Denim Trucker Jacket');
    expect(updatePayload?.style_attributes.brand).toBeUndefined();
  });
});
