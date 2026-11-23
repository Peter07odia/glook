import React from 'react';
import { TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import * as WebBrowser from 'expo-web-browser';
import ProductOffersList, { offerNote } from '../ProductOffersList';
import type { ProductOffer } from '../../../../supabase/functions/_shared/shoppingProductDetails';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'dismiss' }), WebBrowserPresentationStyle: { FULL_SCREEN: 'fullScreen' } }));

const offer = (store: string, total: number, extra: Partial<ProductOffer> = {}): ProductOffer => ({
  store, title: '', link: `https://www.${store.toLowerCase().replace(/\W/g, '')}.com/p`, price: `$${total.toFixed(2)}`, priceNumeric: total,
  total: `$${total.toFixed(2)}`, totalNumeric: total, shipping: 'Free', rating: null, reviews: null, details: [], ...extra,
});

describe('Where to buy', () => {
  let renderer: ReactTestRenderer;
  const rows = () => renderer.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityRole === 'link');
  afterEach(async () => { await act(async () => renderer.unmount()); });

  it('lists stores cheapest first, marks the lowest and opens the chosen store', async () => {
    const offers = [offer('Nike', 115), offer('StockX', 71, { shipping: '+ $9.99' }), offer('Foot Locker', 102.74)];
    await act(async () => { renderer = create(<ProductOffersList offers={offers} />); });
    expect(rows().map(row => row.props.accessibilityLabel)).toEqual([
      'StockX, $71.00, lowest price. Opens the store.',
      'Foot Locker, $102.74. Opens the store.',
      'Nike, $115.00. Opens the store.',
    ]);
    await act(async () => { await rows()[2].props.onPress(); });
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://www.nike.com/p', expect.any(Object));
  });

  it('shows four stores until asked for the rest', async () => {
    const offers = ['A', 'B', 'C', 'D', 'E', 'F'].map((store, i) => offer(store, 100 + i));
    await act(async () => { renderer = create(<ProductOffersList offers={offers} />); });
    expect(rows()).toHaveLength(4);
    const more = renderer.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityRole === 'button')!;
    await act(async () => { more.props.onPress(); });
    expect(rows()).toHaveLength(6);
  });

  it('stays hidden for a single store, which the Shop button already covers', async () => {
    await act(async () => { renderer = create(<ProductOffersList offers={[offer('Nike', 115)]} />); });
    expect(renderer.toJSON()).toBeNull();
  });

  it('describes shipping plainly and skips delivery notes already covered', () => {
    expect(offerNote(offer('A', 1, { shipping: 'Free', details: ['Free delivery Nov 24 – Dec 4', 'In stock'] }))).toBe('Free shipping · In stock');
    expect(offerNote(offer('A', 1, { shipping: '+ $8.99', details: [] }))).toBe('$8.99 shipping');
    expect(offerNote(offer('A', 1, { shipping: '', details: [] }))).toBe('');
  });
});
