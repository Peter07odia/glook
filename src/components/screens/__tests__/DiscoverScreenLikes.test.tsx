import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import DiscoverScreen from '../DiscoverScreen';
import { savedItemsService } from '../../../services/savedItemsService';
import { DISCOVER_CATEGORIES, discoverFeedService } from '../../../services/discoverFeedService';
import { ensureSearchResultIds } from '../../../services/search/searchResultIdentity';

const mockNavigate=jest.fn();
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('@react-navigation/bottom-tabs', () => ({ useBottomTabBarHeight: () => 60 }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
  initialWindowMetrics: { insets: { top: 62 } },
}));
let mockProfile:any=null;
jest.mock('../../../lib/store/userStore', () => ({ useUserStore: () => mockProfile }));
jest.mock('../../../services/discoverFeedService', () => ({
  DISCOVER_CATEGORIES: ['trending', 'for you'],
  getDiscoverCategories: () => ['trending', 'for you'],
  discoverFeedService: { getFeed: jest.fn() },
}));
jest.mock('../../../services/trendingItemsService', () => ({
  trendingItemsService: { getTrendingItems: jest.fn().mockResolvedValue([]) },
}));
jest.mock('../useCatalogDiscovery',()=>({useCatalogDiscovery:()=>({items:mockProducts,total:3,facets:{brands:[],colors:[],styles:[]},loading:false,loadingMore:false,error:null,hasMore:false,loadMore:jest.fn(),refresh:jest.fn()})}));
jest.mock('../../ui/CatalogFilterSheet',()=> 'CatalogFilterSheet');
jest.mock('../../../services/catalogBrowseService',()=>({catalogBrowseService:{getFullProduct:jest.fn(async item=>item)}}));
jest.mock('../../../services/savedItemsService', () => ({
  savedItemsService: { getSavedItems: jest.fn(), toggleItemSaved: jest.fn() },
}));
jest.mock('../../../services/searchItemToWardrobeService', () => ({ searchItemToWardrobeService: {} }));
jest.mock('../../ui/HotspotImageView', () => 'HotspotImageView');
jest.mock('../../ui/ProductPreviewModal', () => 'ProductPreviewModal');
jest.mock('../../ui/ProductBrand', () => 'ProductBrand');
jest.mock('../../ui/Toast', () => 'Toast');
jest.mock('../../ui/FashionLoader', () => ({
  DiscoverMasonrySkeleton: 'DiscoverMasonrySkeleton', LoadingStateBlock: 'LoadingStateBlock',
}));

const mockProducts = ensureSearchResultIds([
  { title: 'Lace blouse', productId: 'blouse-1', brand: 'Brand', image: 'https://img/1.jpg', url: 'https://shop/1', price: '$30.00', currency: 'CAD', enrichedData: { images: ['https://img/1.jpg', 'https://img/1-back.jpg'] } },
  { title: 'Mini dress', productId: 'dress-2', brand: 'Brand', image: 'https://img/2.jpg', url: 'https://shop/2' },
  { title: 'Midi dress', productId: 'dress-3', brand: 'Brand', image: 'https://img/3.jpg', url: 'https://shop/3' },
]);

describe('Discover For You hearts', () => {
  let renderer: ReactTestRenderer;

  const hearts = () => renderer.root.findAllByType(TouchableOpacity)
    .filter(node => /^(Like|Unlike) /.test(node.props.accessibilityLabel || ''));

  beforeEach(async () => {
    jest.clearAllMocks();
    mockProfile=null;
    (savedItemsService.getSavedItems as jest.Mock).mockResolvedValue([]);
    (savedItemsService.toggleItemSaved as jest.Mock).mockResolvedValue(true);
    (discoverFeedService.getFeed as jest.Mock).mockResolvedValue(
      Object.fromEntries(DISCOVER_CATEGORIES.map(category => [category, mockProducts])),
    );
    await act(async () => { renderer = create(<DiscoverScreen />); });
    const forYou = renderer.root.findAllByType(TouchableOpacity)
      .find(node => node.findAll(child => child.type === 'Text' && child.props.children === 'for you').length > 0)!;
    await act(async () => { forYou.props.onPress(); });
  });

  afterEach(async () => { await act(async () => { renderer.unmount(); }); });

  it('preserves status bar clearance when the native tab reports a zero top inset', () => {
    const screen = renderer.root.findAllByType(View)[0];
    expect(StyleSheet.flatten(screen.props.style).paddingTop).toBe(62);
  });

  it('uses the women’s department after profile hydration and preserves an explicit department choice', async () => {
    mockProfile={gender:'female'};
    await act(async()=>{renderer.update(<DiscoverScreen/>);});
    let sheet=renderer.root.findByType('CatalogFilterSheet' as any);
    expect(sheet.props.value.department).toBe('women');expect(sheet.props.defaultDepartment).toBe('women');
    await act(async()=>{sheet.props.onChange({...sheet.props.value,department:'all'});});
    await act(async()=>{renderer.update(<DiscoverScreen/>);});
    sheet=renderer.root.findByType('CatalogFilterSheet' as any);
    expect(sheet.props.value.department).toBe('all');
  });

  it('opens filters from the search-bar icon without opening search', async () => {
    const filter=renderer.root.findAllByType(TouchableOpacity).find(node=>node.props.accessibilityLabel==='Open product filters')!;
    await act(async()=>{filter.props.onPress();});
    expect(renderer.root.findByType('CatalogFilterSheet' as any).props.visible).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('likes and unlikes only the tapped product and persists its stable id', async () => {
    expect(hearts().filter(node => node.props.accessibilityState.selected)).toHaveLength(0);
    await act(async () => { await hearts().find(node => node.props.accessibilityLabel === 'Like Lace blouse')!.props.onPress(); });

    expect(hearts().filter(node => node.props.accessibilityState.selected).map(node => node.props.accessibilityLabel))
      .toEqual(['Unlike Lace blouse']);
    expect(savedItemsService.toggleItemSaved).toHaveBeenCalledWith(expect.objectContaining({ id: mockProducts[0].id }));

    await act(async () => { await hearts().find(node => node.props.accessibilityLabel === 'Unlike Lace blouse')!.props.onPress(); });
    expect(hearts().filter(node => node.props.accessibilityState.selected)).toHaveLength(0);
  });

  it('reverts the selected heart when saving returns a failure', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    (savedItemsService.toggleItemSaved as jest.Mock).mockResolvedValue(false);
    try {
      await act(async () => { await hearts()[0].props.onPress(); });
      expect(hearts().filter(node => node.props.accessibilityState.selected)).toHaveLength(0);
    } finally { warn.mockRestore(); }
  });

  it('preserves the gallery and currency in both a saved item and the preview', async () => {
    const photo = renderer.root.findAllByType('HotspotImageView' as any)
      .find(node => node.props.imageUrl === mockProducts[0].image)!;
    await act(async () => { photo.props.onImagePress(); });
    let preview = renderer.root.findByType('ProductPreviewModal' as any);
    expect(preview.props.product.enrichedData.images).toHaveLength(2);
    expect(preview.props.enableHotspotInspection).toBe(false);
    await act(async () => { await preview.props.onSave(); });
    expect(savedItemsService.toggleItemSaved).toHaveBeenCalledWith(expect.objectContaining({
      currency: 'CAD', enrichedData: mockProducts[0].enrichedData,
    }));
    preview = renderer.root.findByType('ProductPreviewModal' as any);
    expect(preview.props.isSaved).toBe(true);
  });
});
