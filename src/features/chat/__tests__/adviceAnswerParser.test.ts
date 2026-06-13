import { parseAdviceAnswer } from '../adviceAnswerParser';

describe('parseAdviceAnswer', () => {
  it('parses repeated fashion advice sections into cards', () => {
    const result = parseAdviceAnswer(`For professional and minimalist suit styling, consider these classic combinations:
Navy Suit
Shirt: White, Light Blue
Tie: Burgundy, Navy, Grey

Charcoal Grey Suit
Shirt: White, Pale Blue, Light Pink
Tie: Navy, Dark Grey, Forest Green`);

    expect(result).toEqual({
      intro: 'For professional and minimalist suit styling, consider these classic combinations:',
      cards: [
        {
          title: 'Navy Suit',
          rows: [
            {
              label: 'Shirt',
              values: [
                { name: 'White', swatch: '#F8FAFC' },
                { name: 'Light Blue', swatch: '#BFDBFE' },
              ],
            },
            {
              label: 'Tie',
              values: [
                { name: 'Burgundy', swatch: '#7F1D1D' },
                { name: 'Navy', swatch: '#111827' },
                { name: 'Grey', swatch: '#6B7280' },
              ],
            },
          ],
        },
        {
          title: 'Charcoal Grey Suit',
          rows: [
            {
              label: 'Shirt',
              values: [
                { name: 'White', swatch: '#F8FAFC' },
                { name: 'Pale Blue', swatch: '#DBEAFE' },
                { name: 'Light Pink', swatch: '#FBCFE8' },
              ],
            },
            {
              label: 'Tie',
              values: [
                { name: 'Navy', swatch: '#111827' },
                { name: 'Dark Grey', swatch: '#374151' },
                { name: 'Forest Green', swatch: '#14532D' },
              ],
            },
          ],
        },
      ],
    });
  });

  it('keeps prose before and after cards separate from the structured rows', () => {
    const result = parseAdviceAnswer(`Try these reliable pairings.

Black Suit
Shirt: White, Black
Tie: Black, Silver, Dark Red

Tan Suit
Shirt: White, Light Blue
Tie: Navy, Olive Green, Brown

Keep the shoes simple and polished.`);

    expect(result?.intro).toBe('Try these reliable pairings.');
    expect(result?.cards).toHaveLength(2);
    expect(result?.cards[1].title).toBe('Tan Suit');
    expect(result?.outro).toBe('Keep the shoes simple and polished.');
  });

  it('does not parse ordinary conversational advice', () => {
    expect(parseAdviceAnswer('A navy suit is easiest to style with a crisp white shirt and brown shoes.')).toBeNull();
  });

  it('does not parse a single section as a card layout', () => {
    expect(parseAdviceAnswer(`Navy Suit
Shirt: White, Light Blue
Tie: Burgundy, Navy`)).toBeNull();
  });

  it('matches recognized colors to swatch values', () => {
    const result = parseAdviceAnswer(`Classic options:
Navy Suit
Shirt: White, Light Blue
Tie: Burgundy, Grey

Tan Suit
Shirt: Ivory
Tie: Forest Green, Brown`);

    expect(result?.cards[0].rows[0].values[0]).toEqual({
      name: 'White',
      swatch: '#F8FAFC',
    });
    expect(result?.cards[0].rows[1].values[0]).toEqual({
      name: 'Burgundy',
      swatch: '#7F1D1D',
    });
    expect(result?.cards[1].rows[1].values[0]).toEqual({
      name: 'Forest Green',
      swatch: '#14532D',
    });
  });

  it('accepts card headings with trailing colons', () => {
    const result = parseAdviceAnswer(`Classic options:
Navy Suit:
Shirt: White, Light Blue
Tie: Burgundy, Grey

Tan Suit:
Shirt: Ivory
Tie: Forest Green, Brown`);

    expect(result?.cards.map(card => card.title)).toEqual(['Navy Suit', 'Tan Suit']);
  });
});
