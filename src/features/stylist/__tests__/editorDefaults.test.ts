import { stylistEditorDefaults } from '../attributes/editorDefaults';
import { getFixtureWardrobe } from '../__evals__/fixtures/wardrobes';

test('editor starts from the resolved formality, warmth and gender', () => {
  const w = getFixtureWardrobe('mixed-untagged');
  const skirt = w.items.find(i => i.name === 'Black Pleated Midi Skirt')!;
  expect(stylistEditorDefaults(skirt)).toEqual({
    formality: expect.any(Number),
    warmth: expect.any(Number),
    gender: 'female',
  });
});

test('an unknown gender leaves "made for" unselected', () => {
  const w = getFixtureWardrobe('mixed-untagged');
  const sweatshirt = w.items.find(i => i.name === 'Grey Crewneck Sweatshirt')!;
  expect(stylistEditorDefaults(sweatshirt).gender).toBeUndefined();
});

test('a saved override is what the editor shows', () => {
  const w = getFixtureWardrobe('female-full');
  expect(stylistEditorDefaults({ ...w.items[0], attribute_overrides: { formality: 5 } }).formality).toBe(5);
});
