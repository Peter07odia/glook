import React from 'react';
import { FlatList, ScrollView, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import * as WebBrowser from 'expo-web-browser';
import ShoppingProductPreview from '../ShoppingProductPreview';

jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../ZoomableImage', () => 'ZoomableImage');
jest.mock('../SimilarCatalogProducts',()=> 'SimilarCatalogProducts');
jest.mock('../ProductColorPicker',()=> 'ProductColorPicker');
jest.mock('../SimilarStylesShortcut',()=> 'SimilarStylesShortcut');
jest.mock('../ProductBrand', () => 'ProductBrand');
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: 'GestureHandlerRootView' }));
jest.mock('../../navigation/EdgeSwipeBack', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'dismiss' }), WebBrowserPresentationStyle: { FULL_SCREEN: 'fullScreen' } }));

const product = { id: 'dress', title: 'Marine satin & velvet maxi dress', brand: 'MESHKI', price: '$409.00', currency: 'CAD',
  image: 'https://images/front.jpg', url: 'https://www.meshki.us/products/dress?color=black', description: 'A satin bodice and velvet skirt.',
  enrichedData: { images: ['https://images/front.jpg', 'https://images/back.jpg', 'https://images/detail.jpg'], sizes: ['S'], availability: 'out_of_stock' } };

describe('Gallery Index product preview', () => {
  let renderer: ReactTestRenderer;
  const onTryOn = jest.fn(), onSave = jest.fn(), onClose = jest.fn(), onAdd = jest.fn();
  const buttons = () => renderer.root.findAllByType(TouchableOpacity);
  const button = (label: string) => buttons().find(node => node.props.accessibilityLabel === label)!;
  beforeEach(async () => {
    jest.clearAllMocks();
    await act(async () => { renderer = create(<ShoppingProductPreview visible product={product} onClose={onClose}
      onTryOn={onTryOn} onSave={onSave} onAddToWardrobe={onAdd} />); });
  });
  afterEach(async () => { await act(async () => renderer.unmount()); });

  it('shops the exact URL and keeps Try On and wardrobe actions available regardless of stock', async () => {
    await act(async () => { await button('Shop at MESHKI').props.onPress(); });
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(product.url, expect.any(Object));
    await act(async () => { button('Try On').props.onPress(); button('Add to Wardrobe').props.onPress(); });
    expect(onTryOn).toHaveBeenCalledTimes(1); expect(onAdd).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(renderer.toJSON())).not.toContain('out_of_stock');
  });
  it('starts with details collapsed and expands only on request', async () => {
    expect(JSON.stringify(renderer.toJSON())).not.toContain(product.description);
    await act(async () => { button('Product details').props.onPress(); });
    expect(button('Product details').props.accessibilityState.expanded).toBe(true);
    expect(JSON.stringify(renderer.toJSON())).toContain(product.description);
  });
  it('pages actual photos and resets the gallery for a different product', async () => {
    const gallery = renderer.root.findAllByType(FlatList).find(node => node.props.testID === 'product-gallery')!;
    const width = gallery.props.getItemLayout(null, 0).length;
    await act(async () => { gallery.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: width } } }); });
    expect(renderer.root.findAll(node => node.props.accessibilityLabel === 'Product photos')[0].props.accessibilityValue.now).toBe(2);
    await act(async () => { renderer.update(<ShoppingProductPreview visible product={{ ...product, id: 'other' }} onClose={onClose} />); });
    expect(renderer.root.findAll(node => node.props.accessibilityLabel === 'Product photos')[0].props.accessibilityValue.now).toBe(1);
  });
  it('selects the matching full photo when a thumbnail is pressed', async () => {
    await act(async () => { button('Show product photo 3').props.onPress(); });
    expect(button('Show product photo 3').props.accessibilityState.selected).toBe(true);
    expect(renderer.root.findAll(node => node.props.accessibilityLabel === 'Product photos')[0].props.accessibilityValue.now).toBe(3);
  });
  it('keeps the selected-photo count valid when duplicate views are removed for the same product', async () => {
    await act(async()=>{button('Show product photo 3').props.onPress();});
    await act(async()=>{renderer.update(<ShoppingProductPreview visible product={{...product,enrichedData:{images:product.enrichedData.images.slice(0,2)}}} onClose={onClose}/>);});
    const value=renderer.root.findAll(node=>node.props.accessibilityLabel==='Product photos')[0].props.accessibilityValue;
    expect(value.now).toBe(2);expect(value.max).toBe(2);
  });
  it('opens the full gallery from a photo and can return', async () => {
    await act(async () => { button(`View full photo of ${product.title}`).props.onPress(); });
    expect(renderer.root.findAllByType('ZoomableImage' as any).length).toBeGreaterThan(0);
    await act(async () => { button('Close full photo').props.onPress(); });
    expect(renderer.root.findAllByType('ZoomableImage' as any)).toHaveLength(0);
  });
  it('handles one photo, missing details, and a failed image without blocking actions', async () => {
    await act(async () => { renderer.update(<ShoppingProductPreview visible
      product={{ ...product, enrichedData: undefined, description: undefined }} onClose={onClose} onTryOn={onTryOn} />); });
    expect(button('Product details')).toBeUndefined();
    expect(renderer.root.findAll(node => node.props.accessibilityLabel === 'Product photos')).toHaveLength(0);
    await act(async () => { renderer.root.findByType('ExpoImage' as any).props.onError(); });
    expect(button('Retry product photo')).toBeTruthy();
    expect(button('Try On')).toBeTruthy();
    await act(async () => { button('Retry product photo').props.onPress(); });
    expect(renderer.root.findByType('ExpoImage' as any)).toBeTruthy();
  });
  it('offers an in-modal jump only when recommendations exist', async () => {
    const onSelect=jest.fn(), scrollTo=jest.fn();
    await act(async()=>{renderer.unmount();renderer=create(<ShoppingProductPreview visible product={product} onClose={onClose} onSelectSimilar={onSelect}/>);});
    renderer.root.findAllByType(ScrollView).find(n=>n.props.testID==='shopping-product-content')!.instance.scrollTo=scrollTo;
    expect(renderer.root.findAllByType('SimilarStylesShortcut' as any)).toHaveLength(0);
    await act(async()=>{
      renderer.root.findByProps({testID:'similar-styles-anchor'}).props.onLayout({nativeEvent:{layout:{y:900}}});
      renderer.root.findByType('SimilarCatalogProducts' as any).props.onAvailabilityChange(true);
    });
    await act(async()=>{renderer.root.findByType('SimilarStylesShortcut' as any).props.onPress(true);});
    const cue=renderer.root.findByProps({testID:'product-scroll-cue'});
    const footerChildren=cue.parent!.children;
    expect(footerChildren.indexOf(cue)).toBeGreaterThan(footerChildren.findIndex((child:any)=>child.props?.testID==='product-actions'));
    expect(scrollTo).toHaveBeenCalledWith({y:888,animated:true});
    expect(onSelect).not.toHaveBeenCalled();expect(onClose).not.toHaveBeenCalled();
    await act(async()=>{renderer.root.findAllByType(ScrollView).find(n=>n.props.testID==='shopping-product-content')!.props.onScroll({nativeEvent:{contentOffset:{y:700},layoutMeasurement:{height:600}}});});
    expect(renderer.root.findByType('SimilarStylesShortcut' as any).props.visible).toBe(false);
  });
});
