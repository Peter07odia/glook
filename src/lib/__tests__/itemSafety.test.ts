import {
  getBlockedFlatLaySafetyItem,
  getBlockedTryOnSafetyItem,
  getUnsupportedTryOnGarment,
  normalizeItemSafetyStatus,
} from '../itemSafety';

describe('item safety preflight', () => {
  it('normalizes unknown item safety values to unchecked', () => {
    expect(normalizeItemSafetyStatus(undefined)).toBe('unchecked');
    expect(normalizeItemSafetyStatus('')).toBe('unchecked');
    expect(normalizeItemSafetyStatus('unexpected')).toBe('unchecked');
  });

  it('finds the first blocked wardrobe item before try-on', () => {
    const blocked = getBlockedTryOnSafetyItem([
      { id: 'top-1', name: 'Safe Shirt', safety_status: 'allowed' },
      {
        id: 'bottom-1',
        name: 'Blocked Skirt',
        safety_status: 'blocked',
        safety_reason: 'IMAGE_SAFETY',
      },
    ]);

    expect(blocked?.id).toBe('bottom-1');
    expect(blocked?.name).toBe('Blocked Skirt');
    expect(blocked?.reason).toBe('IMAGE_SAFETY');
  });

  it('reads blocked safety status from camelCase UI items and nested style attributes', () => {
    expect(
      getBlockedTryOnSafetyItem([
        {
          id: 'shoe-1',
          title: 'Blocked Shoes',
          safetyStatus: 'blocked',
          style_attributes: {
            safety: {
              reason: 'PROHIBITED_CONTENT',
            },
          },
        },
      ]),
    ).toMatchObject({
      id: 'shoe-1',
      name: 'Blocked Shoes',
      reason: 'PROHIBITED_CONTENT',
    });
  });

  it('reads a blocked garment response from flat-lay conversion before wardrobe save', () => {
    const blocked = getBlockedFlatLaySafetyItem(
      {
        safety_status: 'blocked',
        safety_reason: 'IMAGE_SAFETY',
        safety: {
          status: 'blocked',
          reason: 'IMAGE_SAFETY',
        },
      },
      'Blue Bikini Top',
    );

    expect(blocked).toMatchObject({
      name: 'Blue Bikini Top',
      reason: 'IMAGE_SAFETY',
    });
  });

  it('blocks swimwear detected by item analysis before try-on generation', () => {
    const blocked = getUnsupportedTryOnGarment({
      id: 'bikini-1',
      name: 'Blue Bikini Top',
      analysisCategory: 'swimwear',
      analysisSubCategory: 'bikini top',
    });

    expect(blocked).toMatchObject({
      id: 'bikini-1',
      name: 'Blue Bikini Top',
      reason: 'UNSUPPORTED_TRYON_GARMENT_TYPE',
    });
  });

  it('does not block standard clothing from the category preflight', () => {
    expect(
      getUnsupportedTryOnGarment({
        id: 'shirt-1',
        name: 'Blue Oxford Shirt',
        analysisCategory: 'tops',
        analysisSubCategory: 'button-down shirt',
      }),
    ).toBeNull();
  });
});
