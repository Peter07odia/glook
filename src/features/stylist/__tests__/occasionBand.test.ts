import { occasionToRequirement } from '../occasionBand';

const DATE = '2026-11-16';
const COLD = { tempHighF: 45, tempLowF: 35, chanceOfRain: 10, condition: 'Cloudy' };

const req = (occasion: string, extra: Partial<Parameters<typeof occasionToRequirement>[0]> = {}) =>
  occasionToRequirement({ occasion, date: DATE, forecast: null, ...extra });

describe('occasionToRequirement', () => {
  it.each([
    ['job interview tomorrow', [4, 5]],
    ['client presentation', [4, 5]],
    ['a wedding', [4, 5]],
    ['formal dinner', [4, 5]],
    ['work', [3, 4]],
    ['office day', [3, 4]],
    ['team meeting', [3, 4]],
    ['dinner with friends', [3, 4]],
    ['date night', [3, 4]],
    ['church', [3, 4]],
    ['errands', [2, 2]],
    ['casual hangout', [2, 3]],
    ['the weekend', [2, 3]],
    ['something nice', [2, 3]],
  ])('maps "%s" to formality %j', (occasion, band) => {
    const r = req(occasion);
    expect(r.formality).toEqual(band);
    expect(r.activity).toBe('everyday');
  });

  it('gym and workout are athletic at 1-1, and workout is not work', () => {
    for (const occasion of ['gym', 'morning workout']) {
      const r = req(occasion);
      expect(r.formality).toEqual([1, 1]);
      expect(r.activity).toBe('athletic');
    }
  });

  it('beach and pool are swim at 1-2', () => {
    for (const occasion of ['beach day', 'pool party']) {
      const r = req(occasion);
      expect(r.formality).toEqual([1, 2]);
      expect(r.activity).toBe('swim');
    }
  });

  it('explicit dressiness wins over the keyword band', () => {
    expect(req('interview', { dressiness: [3, 3] }).formality).toEqual([3, 3]);
    expect(req('gym', { dressiness: [4, 2] }).formality).toEqual([2, 4]);
  });

  it('uses the forecast for warmth, outerwear and the label', () => {
    const r = req('interview', { forecast: COLD });
    expect(r.warmth).toEqual([3, 5]);
    expect(r.outerwearRequired).toBe(true);
    expect(r.label).toBe('Interview, 40°F');
    expect(r.date).toBe(DATE);
  });

  it('without a forecast any warmth is allowed and the label is the occasion', () => {
    const r = req('dinner');
    expect(r.warmth).toEqual([1, 5]);
    expect(r.outerwearRequired).toBe(false);
    expect(r.label).toBe('Dinner');
  });

  it('passes modest and look through', () => {
    const r = req('church', { modest: true, look: 'elegant' });
    expect(r.modest).toBe(true);
    expect(r.look).toBe('elegant');
    expect(req('church').modest).toBe(false);
    expect(req('church').look).toBeUndefined();
  });
});
