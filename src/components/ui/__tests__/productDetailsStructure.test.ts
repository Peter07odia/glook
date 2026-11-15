import { structureProductDetails } from '../productDetailsStructure';

const RICK_OWENS =
  'RICK OWENS FW26 TOWER RUNWAY LAB COAT IN CARBONE CARBONE WOOL THIS LAB COAT IS BELOW KNEE LENGTH WITH LONG SLEEVES. ' +
  'IT FEATURES A FLAT COLLAR AND WRAP FRONT THAT SECURES WITH AN ATTACHED, WRAP-AROUND BELT, IN BACK, CREATING BACK DRAPING. ' +
  'IT ALSO FEATURES LEVEL SHOULDER SEAMS, TWO VERTICAL BREAST POCKETS, AND TWO SIDE FRONT POCKETS WITH FLAPS, AND A CENTER BACK VENT. ' +
  'IT IS FULLY LINED AND HAS INTERNAL ZIPPERED POCKETS. THIS HEAVYWEIGHT WOOL BLEND FABRIC HAS A SOFT HANDFEEL. ' +
  'THE CARBONE MELANGE EFFECTIS ACHIEVED BY THE BLEND OF WOOL, LINEN AND NYLON IN MULTIPLE COLORS. ' +
  'A FINAL FULLINGFINISH, GIVES THIS FABRIC ITS COMPACTNESS AND SOFTNESS. ' +
  'COLOR: CARBONEMATERIAL:50% NEW WOOL + 30% LINEN + 20% NYLONFRONT AND POCKETS LINING 100% COTTONBACK AND SLEEVES LINING 100% CUPRO' +
  '50% NEW WOOL + 30% LINEN + 20% NYLONFRONT AND POCKETS LINING 100% COTTONBACK AND SLEEVES LINING 100% CUPRO' +
  'MODEL IS 189CM TALLMODEL WEARS SIZE 48';

describe('structureProductDetails', () => {
  it('organises a shouted run-on retailer description into overview, bullets and facts', () => {
    const result = structureProductDetails(RICK_OWENS, { brand: 'Rick Owens' });

    expect(result.overview).toBe(
      'This lab coat is below knee length with long sleeves. It features a flat collar and wrap front that secures with an attached, wrap-around belt, in back, creating back draping.',
    );
    expect(result.bullets[0]).toBe(
      'It also features level shoulder seams, two vertical breast pockets, and two side front pockets with flaps, and a center back vent',
    );
    expect(result.bullets).toContain('It is fully lined and has internal zippered pockets');
    expect(result.bullets.join(' ')).not.toMatch(/%|MODEL|COLOR:/i);

    expect(result.facts).toEqual([
      { label: 'Colour', values: ['Carbone'] },
      { label: 'Composition', values: ['50% new wool, 30% linen, 20% nylon'] },
      { label: 'Lining', values: ['Front and pockets: 100% cotton', 'Back and sleeves: 100% cupro'] },
      { label: 'Model', values: ['189 cm tall, wears size 48'] },
    ]);
  });

  it('leaves normal sentence-case copy as written and adds feature bullets', () => {
    const result = structureProductDetails(
      'A relaxed linen shirt. Cut for an easy fit. Mother-of-pearl buttons. Composition: 100% linen. Care: Machine wash cold.',
      { features: ['Made in Portugal', 'Mother-of-pearl buttons'] },
    );
    expect(result.overview).toBe('A relaxed linen shirt. Cut for an easy fit.');
    expect(result.bullets).toEqual(['Mother-of-pearl buttons', 'Made in Portugal']);
    expect(result.facts).toEqual([
      { label: 'Composition', values: ['100% linen'] },
      { label: 'Care', values: ['Machine wash cold'] },
    ]);
  });

  it('returns nothing for an empty description or one that only repeats the title', () => {
    expect(structureProductDetails(undefined)).toEqual({ overview: '', bullets: [], facts: [] });
    expect(structureProductDetails('Lab Coat', { title: 'Lab Coat' })).toEqual({ overview: '', bullets: [], facts: [] });
  });
});
