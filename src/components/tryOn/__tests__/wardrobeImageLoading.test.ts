import { markImageLoadFinished, markImageLoadStarted } from '../wardrobeImageLoading';

describe('wardrobe image loading spinner', () => {
  it('shows the spinner while a photo loads for the first time', () => {
    expect(markImageLoadStarted({}, 'wardrobe-1')).toEqual({ 'wardrobe-1': true });
  });

  it('hides the spinner when the photo finishes or fails', () => {
    expect(markImageLoadFinished({ 'wardrobe-1': true }, 'wardrobe-1')).toEqual({ 'wardrobe-1': false });
  });

  it('never brings the spinner back after the photo has loaded once', () => {
    const loaded = { 'wardrobe-1': false };
    expect(markImageLoadStarted(loaded, 'wardrobe-1')).toBe(loaded);
  });

  it('keeps the same state object when nothing changes, so the screen does not re-render', () => {
    const loading = { 'wardrobe-1': true };
    expect(markImageLoadStarted(loading, 'wardrobe-1')).toBe(loading);
    const loaded = { 'wardrobe-1': false };
    expect(markImageLoadFinished(loaded, 'wardrobe-1')).toBe(loaded);
  });

  it('tracks each card separately', () => {
    const states = markImageLoadFinished(markImageLoadStarted({}, 'wardrobe-1'), 'wardrobe-1');
    expect(markImageLoadStarted(states, 'wardrobe-2')).toEqual({ 'wardrobe-1': false, 'wardrobe-2': true });
  });
});
