import React from 'react';

import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ShoppingProductPreview from '../ShoppingProductPreview';

jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../ZoomableImage', () => 'ZoomableImage');
jest.mock('../SimilarCatalogProducts',()=> 'SimilarCatalogProducts');
jest.mock('../ProductBrand', () => 'ProductBrand');
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: 'GestureHandlerRootView' }));
jest.mock('../../navigation/EdgeSwipeBack', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'dismiss' }), WebBrowserPresentationStyle: { FULL_SCREEN: 'fullScreen' } }));

const item = {
  id: 'w1', title: 'Milasandra Pleated Knit Dress', brand: 'MESHKI', url: 'https://meshki.example/p/milasandra',
  image: 'https://cdn.example/1.jpg', source: 'wardrobe', enrichedData: { images: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'] },
} as never;

const labels = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => typeof node.props.accessibilityLabel === 'string').map(node => node.props.accessibilityLabel as string);

describe('wardrobe item view', () => {
  it('shows Edit, Try On and a small cart button, and no similar items', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<ShoppingProductPreview visible product={item} onClose={jest.fn()} onTryOn={jest.fn()}
        onEditDetails={jest.fn()} compactShop hidePrice hideAddToWardrobeButton />);
    });
    const all = labels(tree);
    expect(all).toContain('Edit product details');
    expect(all).toContain('Try On');
    // One shop link, shown as an icon: its label is spoken but never printed.
    const shopLabels = [...new Set(all.filter(label => / at MESHKI$/.test(label)))] as string[];
    expect(shopLabels).toHaveLength(1);
    const printed = tree.root.findAll(n => typeof n.props.children === 'string').map(n => n.props.children as string);
    expect(printed.some(text => shopLabels[0].startsWith(text) && text.length > 2)).toBe(false);
    expect(tree.root.findAll(n => n.type === ('SimilarCatalogProducts' as never))).toHaveLength(0);
  });
});
