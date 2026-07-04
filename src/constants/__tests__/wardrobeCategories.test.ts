import {
  WARDROBE_CATEGORY_OPTIONS,
  WARDROBE_FILTERS,
} from '../wardrobeCategories';

describe('wardrobe category configuration', () => {
  it('provides a visible filter for every editable category', () => {
    const filterCategoryTypes = new Set(
      WARDROBE_FILTERS.map((filter) => filter.categoryType).filter(Boolean)
    );

    expect(
      WARDROBE_CATEGORY_OPTIONS.every((category) =>
        filterCategoryTypes.has(category.type)
      )
    ).toBe(true);
    expect(WARDROBE_FILTERS[1]).toEqual({
      id: 'outfit_set',
      label: 'Sets',
      categoryType: 'outfit_set',
    });
  });

  it('preserves the Shoes filter label and UI identifier for footwear', () => {
    expect(
      WARDROBE_FILTERS.find((filter) => filter.categoryType === 'footwear')
    ).toEqual({
      id: 'shoes',
      label: 'Shoes',
      categoryType: 'footwear',
    });
  });

  it('uses the approved clothing icon for every category', () => {
    expect(
      Object.fromEntries(
        WARDROBE_CATEGORY_OPTIONS.map(({ type, icon }) => [type, icon])
      )
    ).toEqual({
      outfit_set: 'stack',
      tops: 't-shirt',
      bottoms: 'pants',
      dresses: 'dress',
      outerwear: 'coat-hanger',
      footwear: 'sneaker',
      accessories: 'handbag',
    });
  });
});
