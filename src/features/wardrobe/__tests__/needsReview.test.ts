import { countNeedsReview, needsStylistReview } from '../needsReview';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const item = (over: Partial<SavedWardrobeItem> & { stylist?: Record<string, unknown> } = {}): SavedWardrobeItem => {
  const { stylist, ...rest } = over;
  return {
    id: 'i',
    membership_id: 'm',
    is_favorite: false,
    name: 'Grey Crewneck Sweater',
    image_url: '',
    source_type: 'user_upload',
    category_type: 'tops',
    gender_target: 'female',
    style_attributes: { categorization: stylist ? { stylist } : {} },
    ...rest,
  };
};

test('low model confidence without an override needs review', () => {
  expect(needsStylistReview(item({ stylist: { formality: 3, confidence: 0.5 } }))).toBe(true);
});

test('a formality override clears it', () => {
  expect(needsStylistReview(item({ stylist: { formality: 3, confidence: 0.5 }, attribute_overrides: { formality: 3 } }))).toBe(
    false,
  );
});

test('confident and gendered items do not need review', () => {
  expect(needsStylistReview(item({ stylist: { formality: 3, confidence: 0.9 } }))).toBe(false);
});

test('unknown gender on a garment needs review, on an accessory does not', () => {
  expect(needsStylistReview(item({ gender_target: 'unknown' }))).toBe(true);
  expect(needsStylistReview(item({ gender_target: 'unknown', category_type: 'accessories', name: 'Leather Belt' }))).toBe(false);
});

test('a skirt with no tag resolves to female by garment type, so it does not need review', () => {
  expect(needsStylistReview(item({ gender_target: 'unknown', name: 'Pleated Midi Skirt', category_type: 'bottoms' }))).toBe(false);
});

test('countNeedsReview counts them', () => {
  expect(
    countNeedsReview([
      item({ stylist: { confidence: 0.2 } }),
      item({ stylist: { confidence: 0.95 } }),
      item({ gender_target: 'unknown' }),
    ]),
  ).toBe(2);
});

test('the wardrobe screen shows the banner and can filter to these items', () => {
  const { readFileSync } = require('fs');
  const { join } = require('path');
  const source: string = readFileSync(join(__dirname, '../../../components/screens/WardrobeScreen.tsx'), 'utf8');
  expect(source).toContain('items need a quick check');
  expect(source).toContain('Confirm dressiness and warmth so Gem styles them correctly.');
  expect(source).toContain('needsStylistReview(item.raw)');
});
