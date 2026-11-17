import { matchesComfort } from '../comfort';
it('respects explicit fit, footwear and coverage avoidances without banning unrelated garments', () => {
  expect(matchesComfort('Fitted tee', 'tops', 'No tight tops')).toBe(false);
  expect(matchesComfort('Skinny jeans', 'bottoms', 'No tight tops')).toBe(true);
  expect(matchesComfort('Skinny jeans', 'bottoms', 'Relaxed fits')).toBe(false);
  expect(matchesComfort('Block heel pumps', 'footwear', 'No heels')).toBe(false);
  expect(matchesComfort('Backless dress', 'dresses', 'Modest')).toBe(false);
  expect(matchesComfort('Opaque maxi dress', 'dresses', 'More coverage', 'high')).toBe(true);
  expect(matchesComfort('Cropped tee', 'tops', 'No cropped tops')).toBe(false);
});
