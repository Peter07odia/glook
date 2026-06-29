import { buildAdviceSearchPayload, parseAdviceAnswer } from '../adviceAnswerParser';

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

  it('parses advice sections that include one short description before item rows', () => {
    const result = parseAdviceAnswer(`Styling a brown tuxedo offers a sophisticated alternative to black. Here are two distinct approaches:
Classic Evening Sophistication:
This look emphasizes traditional elegance, perfect for formal events.
Jacket: Brown single-breasted tuxedo jacket
Shirt: Crisp white pleated tuxedo shirt
Bow Tie: Dark brown silk bow tie
Pants: Matching brown tuxedo trousers

Modern Artistic Glamour:
This option uses a warmer contemporary palette for creative professional environments.
Jacket: Brown single-breasted tuxedo jacket
Shirt: Copper satin shirt
Pants: Matching brown tuxedo trousers
Shoes: Brown leather loafers`);

    expect(result?.intro).toBe(
      'Styling a brown tuxedo offers a sophisticated alternative to black. Here are two distinct approaches:'
    );
    expect(result?.cards.map(card => card.title)).toEqual([
      'Classic Evening Sophistication',
      'Modern Artistic Glamour',
    ]);
    expect(result?.cards[0].description).toBe(
      'This look emphasizes traditional elegance, perfect for formal events.'
    );
    expect(result?.cards[0].rows.map(row => row.label)).toEqual([
      'Jacket',
      'Shirt',
      'Bow Tie',
      'Pants',
    ]);
  });
});

describe('parseAdviceAnswer — instructed format', () => {
  it('parses heading + Label: value options into cards', () => {
    const text = [
      'Here are two ways to wear it:',
      'Smart Casual Look:',
      'Top: white oxford shirt',
      'Bottom: navy chinos',
      'Shoes: brown loafers',
      'Weekend Look:',
      'Top: grey tee',
      'Bottom: dark jeans',
      'Shoes: white sneakers',
      'Both keep it polished but relaxed.',
    ].join('\n');
    const result = parseAdviceAnswer(text);
    expect(result).not.toBeNull();
    expect(result!.cards.map(c => c.title)).toEqual(['Smart Casual Look', 'Weekend Look']);
    expect(result!.cards[0].rows.map(r => r.label)).toEqual(['Top', 'Bottom', 'Shoes']);
    expect(result!.intro).toMatch(/two ways/i);
    expect(result!.outro).toMatch(/polished/i);
  });

  it('attaches color swatches to known color values', () => {
    const text = [
      'Two palettes:',
      'Cool Palette:',
      'Base: navy, grey',
      'Accent: white, light blue',
      'Warm Palette:',
      'Base: tan, cream',
      'Accent: burgundy, olive',
    ].join('\n');
    const result = parseAdviceAnswer(text)!;
    const navy = result.cards[0].rows[0].values.find(v => v.name.toLowerCase() === 'navy');
    expect(navy?.swatch).toBeTruthy();
  });

  it('returns null for a single conversational answer (no forced cards)', () => {
    expect(parseAdviceAnswer('Navy pairs really well with white and tan. Add brown shoes to finish.')).toBeNull();
  });

  it('returns null for one option only (needs 2+ to be card-worthy)', () => {
    const text = ['One idea:', 'Office Look:', 'Top: blazer', 'Bottom: trousers'].join('\n');
    expect(parseAdviceAnswer(text)).toBeNull();
  });
});

describe('buildAdviceSearchPayload', () => {
  it('uses the selected advice card title and rows to build searchable terms', () => {
    const result = parseAdviceAnswer(`Three ways:
Glamorous Professional Look:
Jacket: Brown tuxedo jacket
Pants: Matching brown tuxedo trousers
Shoes: Brown leather loafers

Streetwear Edge Look:
Jacket: Brown tuxedo jacket
Top: Oversized graphic t-shirt
Shoes: White sneakers`);

    const payload = buildAdviceSearchPayload(result!.cards[0]);

    expect(payload.query).toBe('Glamorous Professional Look brown tuxedo jacket matching brown tuxedo trousers brown leather loafers');
    expect(payload.itemQueries).toEqual([
      'brown tuxedo jacket',
      'matching brown tuxedo trousers',
      'brown leather loafers',
    ]);
  });
});
