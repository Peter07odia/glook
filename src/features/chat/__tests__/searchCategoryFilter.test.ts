import {
  buildPlannerFindQuery,
  buildPlannerFindQueries,
  filterSearchResultsForCategory,
  rankSearchResultsForOutfit,
  shortlistSearchResultsForVisualReview,
} from '../searchCategoryFilter';

const result = (title: string, description?: string) => ({
  id: title,
  title,
  description,
  brand: 'Test',
  url: `https://shop.example/${encodeURIComponent(title)}`,
}) as any;

describe('filterSearchResultsForCategory', () => {
  const mixedResults = [
    result('Fashion Nova Delia Lace Mini Dress'),
    result('Pointed slingback pumps'),
    result('Wide leg tailored trousers'),
    result('Linen blouse'),
    result('Two-piece matching set'),
  ];

  it('never shows dresses in a shoes picker', () => {
    expect(filterSearchResultsForCategory(mixedResults, 'footwear').map(item => item.title))
      .toEqual(['Pointed slingback pumps']);
  });

  it('allows a vague provider model name into visual review only when the slot supplies a category hint', () => {
    const vaguePump = {
      ...result("Marc Fisher Women's Hadya"),
      plannerCategoryHint: 'footwear',
      image: 'https://images.example/hadya.jpg',
    };
    expect(shortlistSearchResultsForVisualReview(
      [vaguePump],
      'footwear',
      ['Black ruched mini dress', 'evening'],
    )).toHaveLength(1);
    expect(rankSearchResultsForOutfit(
      [vaguePump],
      'footwear',
      ['Black ruched mini dress', 'evening'],
    )).toHaveLength(0);
  });

  it.each([
    ['dresses', 'Fashion Nova Delia Lace Mini Dress'],
    ['bottoms', 'Wide leg tailored trousers'],
    ['tops', 'Linen blouse'],
    ['outfit_set', 'Two-piece matching set'],
  ] as const)('keeps only %s results', (category, expectedTitle) => {
    expect(filterSearchResultsForCategory(mixedResults, category).map(item => item.title))
      .toEqual([expectedTitle]);
  });
});

describe('buildPlannerFindQuery', () => {
  it('keeps outfit context for compatibility while strongly requiring shoes', () => {
    const query = buildPlannerFindQuery({
      target: 'shoes',
      expectedCategory: 'footwear',
      genderToken: 'women',
      matchingContext: ['Sunday dinner', 'Pink lace mini dress'],
    });

    expect(query).toBe("women's pink slingback kitten heels strappy sandals for a dress");
  });

  it('provides short broader fallbacks without weather or full product names', () => {
    expect(buildPlannerFindQueries({
      target: 'shoes',
      expectedCategory: 'footwear',
      genderToken: 'women',
      matchingContext: [
        '80 F/57 F Sunny (3% rain)',
        'Fashion Nova Anaya Sleeveless High Neck Black Mini Dress',
      ],
    })).toEqual([
      "women's black pointed toe pumps slingback heels for a dress",
      "women's heels pumps slingbacks dress shoes",
      "women's shoes",
    ]);
  });

  it('uses detailed dress material and silhouette to vary shoe searches', () => {
    expect(buildPlannerFindQueries({
      target: 'shoes',
      expectedCategory: 'footwear',
      genderToken: 'women',
      matchingContext: [
        'Black sleeveless high-neck faux leather mini dress with a sleek glossy bodycon silhouette',
      ],
    })).toEqual([
      "women's black pointed toe pumps ankle strap stiletto heels for a dress",
      "women's slingback heels strappy sandals",
      "women's shoes",
    ]);
  });

  it('preserves male sporty matching instead of forcing dress footwear', () => {
    expect(buildPlannerFindQuery({
      target: 'shoes',
      expectedCategory: 'footwear',
      genderToken: 'men',
      matchingContext: ['Grey hoodie', 'Black joggers', 'athleisure'],
    })).toBe("men's grey stylish sneakers for a sporty outfit");
  });
});

describe('rankSearchResultsForOutfit', () => {
  it('rejects athletic sneakers and prioritizes elegant footwear for a dress', () => {
    const footwear = [
      result('Nike Air Max 270 Premium Sneakers'),
      result('Pointed slingback pumps'),
      result('Strappy kitten heel sandals'),
    ];

    expect(rankSearchResultsForOutfit(
      footwear,
      'footwear',
      ['Fashion Nova Backless Ruched Mini Dress', 'party'],
    ).map(item => item.title)).toEqual([
      'Pointed slingback pumps',
      'Strappy kitten heel sandals',
    ]);
  });

  it('rejects running and casual comfort shoes even when the brand was not in the original filter', () => {
    const footwear = [
      result("On Women's Cloudrunner 2"),
      result("Brooks Women's Ghost Max"),
      result("SKECHERS Women's Go Walk Slip-On"),
      result("Betsey Johnson Women's Clark Pump"),
    ];

    expect(rankSearchResultsForOutfit(
      footwear,
      'footwear',
      ['Fashion Nova Anaya Sleeveless High Neck Mini Dress', 'evening'],
    ).map(item => item.title)).toEqual(["Betsey Johnson Women's Clark Pump"]);
  });

  it('keeps athletic footwear for a sporty outfit', () => {
    const footwear = [
      result('Pointed slingback pumps'),
      result('Nike Air Max 270 Premium Sneakers'),
    ];

    expect(rankSearchResultsForOutfit(
      footwear,
      'footwear',
      ['Hoodie and joggers matching set', 'athleisure'],
    ).map(item => item.title)).toEqual(['Nike Air Max 270 Premium Sneakers']);
  });

  it('ranks a matching shoe colour ahead of another compatible heel', () => {
    const footwear = [
      result('Ivory pointed pumps'),
      result('Black slingback heels'),
    ];

    expect(rankSearchResultsForOutfit(
      footwear,
      'footwear',
      ['Black sleeveless mini dress', 'dinner'],
    ).map(item => item.title)).toEqual([
      'Black slingback heels',
      'Ivory pointed pumps',
    ]);
  });
});
