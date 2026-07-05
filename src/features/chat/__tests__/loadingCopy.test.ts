import { statusCopyFor } from '../loadingCopy';

describe('statusCopyFor', () => {
  it('escalates regular copy over time', () => {
    expect(statusCopyFor('regular', 0)).toBe('Gem is thinking...');
    expect(statusCopyFor('regular', 6000)).toBe('Still thinking — good style takes a second...');
  });

  it('walks outfit copy through three phases', () => {
    expect(statusCopyFor('outfit', 0)).toBe('Styling your look...');
    expect(statusCopyFor('outfit', 5000)).toBe('Choosing pieces that work together...');
    expect(statusCopyFor('outfit', 10000)).toBe('Almost there — finishing your look...');
  });

  it('maps weekly stages regardless of elapsed time', () => {
    expect(statusCopyFor('weekly_plan', 0, 'strategy')).toBe('Analyzing your wardrobe...');
    expect(statusCopyFor('weekly_plan', 99999, 'selection')).toBe('Selecting outfits for each day...');
    expect(statusCopyFor('weekly_plan', 0, 'critique')).toBe('Quality-checking the week...');
  });

  it('covers search', () => {
    expect(statusCopyFor('search', 0)).toBe('Finding real products...');
  });

  it('switches exactly at the >= boundaries', () => {
    expect(statusCopyFor('outfit', 4499)).toBe('Styling your look...');
    expect(statusCopyFor('outfit', 4500)).toBe('Choosing pieces that work together...');
    expect(statusCopyFor('outfit', 8999)).toBe('Choosing pieces that work together...');
    expect(statusCopyFor('outfit', 9000)).toBe('Almost there — finishing your look...');
    expect(statusCopyFor('regular', 4999)).toBe('Gem is thinking...');
    expect(statusCopyFor('regular', 5000)).toBe('Still thinking — good style takes a second...');
  });
});
