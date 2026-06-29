import fs from 'fs';
import path from 'path';

describe('SizeSelection charts', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'SizeSelection.tsx'), 'utf8');

  it('renders size chips in horizontal swipeable rails', () => {
    expect(source).toContain('horizontal');
    expect(source).toContain('renderChipRail');
    expect(source).toContain('showsHorizontalScrollIndicator={false}');
    expect(source).toContain('chipRail');
  });

  it('includes extended women size charts', () => {
    expect(source).toContain("FEMALE_TOP_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '1X', '2X', '3X', '4X']");
    expect(source).toContain("FEMALE_US_BOTTOM_SIZES = ['00', '0', '2', '4', '6', '8', '10', '12', '14', '16', '18', '20', '22', '24']");
    expect(source).toContain("FEMALE_WAIST_BOTTOM_SIZES = ['23', '24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36']");
    expect(source).toContain("FEMALE_SHOE_SIZES = ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '12']");
  });

  it('captures women fit modifiers and bra sizing as optional fields', () => {
    expect(source).toContain('FIT_SCALE_OPTIONS');
    expect(source).toContain('BRA_BAND_OPTIONS');
    expect(source).toContain('BRA_CUP_OPTIONS');
    expect(source).toContain('bottomSizeMode');
    expect(source).toContain('braBand');
    expect(source).toContain('braCup');
  });
});
