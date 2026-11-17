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

describe('one-piece garments', () => {
  it.each(['jumpsuit', 'knit romper', 'playsuit', 'catsuit'])('files a "%s" read as a top under dresses', async (subCategory) => {
    const payload = await itemCategorizationService.buildPayloadFromAnalysis(
      { ...denimAnalysis, category: 'tops', subCategory, description: `A black ${subCategory}.` },
      null,
      { skipCategoryLookup: true },
    );
    expect(payload.categoryType).toBe('dresses');
  });

  it('keeps a jumpsuit-print top as a top only when the item is not one piece', async () => {
    const payload = await itemCategorizationService.buildPayloadFromAnalysis(
      { ...denimAnalysis, category: 'tops', subCategory: 'cropped tee', description: 'A cropped tee.' },
      null,
      { skipCategoryLookup: true },
    );
    expect(payload.categoryType).toBe('tops');
  });
});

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

  it.each([
    { category: 'accessories' as const, subCategory: 'necklace', expected: 'accessories',
      description: 'A yellow gold cross pendant set with six clear stones on a delicate necklace chain.' },
    { category: 'shoes' as const, subCategory: 'heeled sandals', expected: 'footwear',
      description: 'A brown leather heeled sandal set on a high stiletto heel.' },
  ])('keeps $subCategory out of clothing sets and clears old automatic set flags', async ({ category, subCategory, expected, description }) => {
    const originalAttributes = { categoryType: 'outfit_set', extraction: { kind: 'set' }, brand: 'Brand' };
    const result = await itemCategorizationService.buildPayloadFromAnalysis({
      ...denimAnalysis, category, subCategory, description,
    }, originalAttributes, { skipCategoryLookup: true });
    expect(result.categoryType).toBe(expected);
    expect(result.styleAttributes).toMatchObject({
      categoryType: expected, extraction: { kind: 'piece' }, brand: 'Brand',
      categorization: { categoryType: expected, supabaseCategoryName: expected },
    });
    expect(originalAttributes.extraction.kind).toBe('set');
  });

  it('keeps a real matching clothing set together', async () => {
    const result = await itemCategorizationService.buildPayloadFromAnalysis({
      ...denimAnalysis, category: 'loungewear', subCategory: 'tracksuit set',
      description: 'A pink velour tracksuit set with a cropped hoodie and matching wide-leg pants.',
    }, { source_title: 'Ed Hardy Flying Skull Pant Set' }, { skipCategoryLookup: true });
    expect(result.categoryType).toBe('outfit_set');
    expect(result.styleAttributes.extraction.kind).toBe('set');
  });

  it('preserves an explicitly selected Discover set even if analysis describes one component', async () => {
    const result = await itemCategorizationService.buildPayloadFromAnalysis(denimAnalysis, {
      source_title: 'Denim jacket and skirt',
      extraction: { composition: 'detected_set', kind: 'set', members: ['jacket', 'skirt'] },
    }, { skipCategoryLookup: true });
    expect(result.categoryType).toBe('outfit_set');
    expect(result.styleAttributes.extraction.members).toEqual(['jacket', 'skirt']);
  });
});
