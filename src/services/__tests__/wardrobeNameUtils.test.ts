import {
  cleanSearchTitle,
  looksLikeJunkName,
  buildItemDisplayName,
  getConfidentVisibleBrand,
} from '../wardrobeNameUtils';

describe('cleanSearchTitle', () => {
  it('truncates at SEO separators and strips site suffixes', () => {
    expect(cleanSearchTitle('v-waist long baggy jeans in Blue | Saint Laurent | YSL EN-RO'))
      .toBe('v-waist long baggy jeans in Blue');
    expect(cleanSearchTitle('CHAIN BAGS - WOMEN HANDBAGS | CELINE'))
      .toBe('Chain Bags');
  });

  it('de-shouts ALL-CAPS titles to title case', () => {
    expect(cleanSearchTitle('WOMEN HANDBAGS LEATHER')).toBe('Women Handbags Leather');
  });

  it('caps length at 60 chars without cutting words', () => {
    const long = 'Super soft oversized premium heavyweight organic cotton crewneck sweatshirt for everyday wear';
    const cleaned = cleanSearchTitle(long);
    expect(cleaned.length).toBeLessThanOrEqual(60);
    expect(cleaned.endsWith(' ')).toBe(false);
  });

  it('keeps already-clean titles unchanged', () => {
    expect(cleanSearchTitle('Black Crew Neck Tee')).toBe('Black Crew Neck Tee');
  });

  it('picks the longest segment when the first is a short junk word', () => {
    expect(cleanSearchTitle('Sale | Black Dress for Women | SiteName'))
      .toBe('Black Dress for Women');
  });

  it('strips trademark glyphs', () => {
    expect(cleanSearchTitle("Levi's® 501 Jeans")).toBe("Levi's 501 Jeans");
  });

  it('drops dash-suffixed variants by design (vision rename restores color later)', () => {
    expect(cleanSearchTitle('Nike Air Max 90 - White')).toBe('Nike Air Max 90');
  });
});

describe('looksLikeJunkName', () => {
  it('detects filename-style names', () => {
    expect(looksLikeJunkName('IMG_7243-BAD168E0-6E15-4763-91D2')).toBe(true);
    expect(looksLikeJunkName('DSC04211.jpg')).toBe(true);
    expect(looksLikeJunkName('photo_2024-11-02 14.22.01')).toBe(true);
  });

  it('detects SEO/category-page titles', () => {
    expect(looksLikeJunkName("Women's denim: jackets, pants & skirts | Dolce&Gabbana®")).toBe(true);
    expect(looksLikeJunkName('CHAIN BAGS - WOMEN HANDBAGS | CELINE')).toBe(true);
  });

  it('accepts normal garment names', () => {
    expect(looksLikeJunkName('Black Crew Neck Tee')).toBe(false);
    expect(looksLikeJunkName('Pink Mini Bag')).toBe(false);
    expect(looksLikeJunkName("Women's High-Rise Ponte Pants")).toBe(false);
  });

  it('does not treat trademark symbols as junk', () => {
    expect(looksLikeJunkName('Ray-Ban® Aviator Sunglasses')).toBe(false);
  });

  it('detects placeholder names', () => {
    expect(looksLikeJunkName('Untitled')).toBe(true);
    expect(looksLikeJunkName('New Item 3')).toBe(true);
    expect(looksLikeJunkName('Fashion Item')).toBe(true);
    expect(looksLikeJunkName('Uploaded Fashion Item')).toBe(true);
  });
});

describe('buildItemDisplayName', () => {
  it('builds Color + SubCategory from analysis', () => {
    const analysis: any = {
      category: 'accessories',
      subCategory: 'mini bag',
      colors: { primary: 'pink' },
      description: 'A pink leather mini crossbody bag',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis)).toBe('Pink Mini Bag');
  });

  it('falls back to category when no subCategory', () => {
    const analysis: any = {
      category: 'footwear',
      colors: { primary: 'white' },
      description: '',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis)).toBe('White Footwear');
  });

  it('prepends brand when provided', () => {
    const analysis: any = {
      category: 'tops',
      subCategory: 't-shirt',
      colors: { primary: 'beige' },
      description: '',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis, 'Dior')).toBe('Beige Dior T-shirt');
  });

  it('adds specific fit and material descriptors without duplicating the garment name', () => {
    const analysis: any = {
      category: 'outerwear',
      subCategory: 'denim trucker jacket',
      colors: { primary: 'light blue' },
      materials: ['denim'],
      fitType: 'oversized',
      description: 'A light blue oversized denim trucker jacket.',
      styles: [],
      confidence: 0.95,
    };

    expect(buildItemDisplayName(analysis)).toBe('Light Blue Oversized Denim Trucker Jacket');
  });

  it('returns null when analysis has no category', () => {
    expect(buildItemDisplayName({ colors: {} } as any)).toBeNull();
  });
});

describe('getConfidentVisibleBrand', () => {
  it('accepts a confidently read label brand', () => {
    expect(getConfidentVisibleBrand({
      brandHints: ["Rolla's"],
      brandConfidence: 0.94,
      brandEvidence: 'label',
    } as any)).toBe("Rolla's");
  });

  it('rejects guessed, low-confidence, and generic brands', () => {
    expect(getConfidentVisibleBrand({
      brandHints: ['Levi\'s'],
      brandConfidence: 0.94,
      brandEvidence: 'none',
    } as any)).toBeNull();
    expect(getConfidentVisibleBrand({
      brandHints: ['Levi\'s'],
      brandConfidence: 0.4,
      brandEvidence: 'logo',
    } as any)).toBeNull();
    expect(getConfidentVisibleBrand({
      brandHints: ['Unknown Brand'],
      brandConfidence: 0.99,
      brandEvidence: 'label',
    } as any)).toBeNull();
  });
});
