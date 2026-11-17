import { finderMoney } from './finderMoney';

describe('Finder source currencies', () => {
  it.each(['EUR', 'GBP', 'JPY', 'INR', 'AUD', 'CAD', 'USD'])('retains explicit %s without conversion', currency => {
    expect(finderMoney({ value: '125.00', extracted_value: 125, currency }))
      .toEqual({ price: `${currency} ${currency === 'JPY' ? '125' : '125.00'}`, priceNumeric: 125, currency });
  });
  it('never guesses USD from a dollar sign or accepts a symbol as an ISO code', () => {
    expect(finderMoney({ value: '$25', extracted_value: 25, currency: '$' }))
      .toEqual({ price: '$25', priceNumeric: 25 });
    expect(finderMoney({ value: '25', extracted_value: 25, currency: 'ZZZ' }).currency).toBeUndefined();
  });
  it('reads an explicit code from text and rejects nonfinite or negative numeric prices', () => {
    expect(finderMoney({ value: 'EUR 22.95', extracted_value: 22.95 }).currency).toBe('EUR');
    expect(finderMoney({ extracted_value: Infinity }).priceNumeric).toBeNull();
    expect(finderMoney({ extracted_value: -1 }).priceNumeric).toBeNull();
    expect(finderMoney({ value: 'GBP -1', extracted_value: -1, currency: 'GBP' }).price).toBeNull();
    expect(finderMoney(null)).toEqual({ price: null, priceNumeric: null });
  });
});
