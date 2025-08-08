import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ScrollView,
  TouchableOpacity,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Heart,
} from 'lucide-react-native';

import { colors } from '../../constants/colors';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { useAuth } from '../../contexts/AuthContext';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { LoadingOverlay } from '../ui/FashionLoader';

const { width } = Dimensions.get('window');

// Try-on focused categories
const defaultCategories = [
  { id: 'all', label: 'All Items' },
  { id: 'tops', label: 'Tops' },
  { id: 'bottoms', label: 'Bottoms' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'outerwear', label: 'Outerwear' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessories', label: 'Accessories' }
];

// Sample wardrobe items - will connect to real data later
const sampleWardrobeItems = [
  {
    id: 'item-1',
    name: 'Classic White T-Shirt',
    category: 'tops',
    price: '$29.99',
    brand: 'Nike',
    image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-15',
  },
  {
    id: 'item-2',
    name: 'Blue Denim Jeans',
    category: 'bottoms',
    price: '$79.99',
    brand: "Levi's",
    image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-14',
  },
  {
    id: 'item-3',
    name: 'Black Leather Jacket',
    category: 'outerwear',
    price: '$199.99',
    brand: 'Zara',
    image: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-13',
  },
  {
    id: 'item-4',
    name: 'White Sneakers',
    category: 'footwear',
    price: '$89.99',
    brand: 'Adidas',
    image: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-12',
  },
  {
    id: 'item-5',
    name: 'Red Summer Dress',
    category: 'dresses',
    price: '$49.99',
    brand: 'H&M',
    image: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-11',
  },
  {
    id: 'item-6',
    name: 'Gold Necklace',
    category: 'accessory',
    price: '$79.99',
    brand: 'Zara',
    image: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-10',
  },
  {
    id: 'item-7',
    name: 'Cotton Hoodie',
    category: 'tops',
    price: '$65.00',
    brand: 'Nike',
    image: 'https://images.unsplash.com/photo-1556821840-3a9fbc14c1bf?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-09',
  },
  {
    id: 'item-8',
    name: 'Running Shoes',
    category: 'footwear',
    price: '$120.00',
    brand: 'Adidas',
    image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-08',
  },
];

export default function WardrobeScreen() {
  const insets = useSafeAreaInsets();
  const { user: authUser } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [wardrobeItems, setWardrobeItems] = useState<any[]>([]);
  const [favorites, setFavorites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [loadingModal, setLoadingModal] = useState(false);

  useEffect(() => {
    loadItems();
  }, []);

  // Reload when screen comes into focus (in case items were added from search)
  useFocusEffect(
    React.useCallback(() => {
      loadItems();
    }, [authUser?.id])
  );


  const loadItems = async () => {
    try {
      setLoading(true);
      console.log('🔄 Loading wardrobe items from Supabase...');
      
      if (!authUser?.id) {
        console.log('No authenticated user, loading empty wardrobe');
        setWardrobeItems([]);
        setLoading(false);
        return;
      }

      // Load wardrobe items from Supabase
      const items = await searchItemToWardrobeService.getWardrobeItems(authUser.id);
      
      console.log('📦 Loaded wardrobe data from Supabase:', {
        wardrobeItems: items.length
      });
      
      // Convert to format expected by the UI
      const formattedItems = items.map(item => ({
        id: item.id,
        title: item.name,
        name: item.name,
        image: item.image_url,
        price: item.price ? `$${item.price.toFixed(2)}` : 'Price N/A',
        brand: item.brand || 'Unknown Brand'
      }));
      
      setWardrobeItems(formattedItems as any);
      
    } catch (error) {
      console.error('Failed to load wardrobe items from Supabase:', error);
      // Fallback to empty data
      setWardrobeItems([]);
    } finally {
      setLoading(false);
    }
  };

  // Use simplified categories focused on try-on
  const categoryOptions = defaultCategories;

  // Use wardrobe items if available, otherwise fallback to sample
  const displayItems = wardrobeItems.length > 0 ? wardrobeItems : sampleWardrobeItems;
  
  // Helper function to get item name
  const getItemName = (item: any): string => {
    return item.title || item.name || '';
  };

  // Helper function to get item brand
  const getItemBrand = (item: any): string => {
    return item.brand || 'Unknown Brand';
  };

  // Helper function to infer category from item name (try-on focused)
  const inferCategory = (itemName: string): string => {
    const name = itemName.toLowerCase();
    
    if (name.includes('shirt') || name.includes('t-shirt') || name.includes('blouse') || 
        name.includes('top') || name.includes('sweater') || name.includes('hoodie') ||
        name.includes('tank') || name.includes('polo')) {
      return 'tops';
    }
    if (name.includes('jeans') || name.includes('pants') || name.includes('trousers') || 
        name.includes('shorts') || name.includes('skirt') || name.includes('leggings')) {
      return 'bottoms';
    }
    if (name.includes('dress') || name.includes('gown')) {
      return 'dresses';
    }
    if (name.includes('jacket') || name.includes('coat') || name.includes('blazer') || 
        name.includes('cardigan') || name.includes('vest') || name.includes('hoodie')) {
      return 'outerwear';
    }
    if (name.includes('shoes') || name.includes('sneakers') || name.includes('boots') || 
        name.includes('sandals') || name.includes('heels') || name.includes('flats') ||
        name.includes('loafers') || name.includes('oxfords')) {
      return 'shoes';
    }
    if (name.includes('bag') || name.includes('purse') || name.includes('backpack') ||
        name.includes('necklace') || name.includes('earring') || name.includes('bracelet') ||
        name.includes('ring') || name.includes('watch') || name.includes('sunglasses') ||
        name.includes('glasses') || name.includes('hat') || name.includes('cap') ||
        name.includes('scarf') || name.includes('belt') || name.includes('glove')) {
      return 'accessories';
    }
    
    // Default to tops for try-on compatibility
    return 'tops';
  };

  // Filter items based on selected category
  const filteredItems = selectedCategory === 'all' 
    ? displayItems
    : displayItems.filter(item => {
        const itemName = getItemName(item);
        const inferredCategory = inferCategory(itemName);
        
        // Check both the inferred category and explicit category (for sample data)
        return inferredCategory === selectedCategory || (item as any).category === selectedCategory;
      });

  const handleItemPress = async (item: any) => {
    console.log('Selected wardrobe item:', item.id);
    
    setLoadingModal(true);
    
    // Convert wardrobe item to the format expected by ProductPreviewModal
    const modalProduct = {
      id: item.id,
      title: item.title || item.name,
      brand: item.brand || 'Unknown Brand',
      price: item.price || 'Price N/A',
      originalPrice: item.originalPrice,
      image: item.image || (item.images && item.images[0]) || 'https://via.placeholder.com/300x400',
      description: item.description || `${item.title || item.name} from your wardrobe`,
      url: item.url,
      source: 'wardrobe' as const,
      discount: undefined,
    };
    
    setSelectedProduct(modalProduct);
    
    // Add a small delay for better UX - simulating data preparation
    await new Promise(resolve => setTimeout(resolve, 600));
    
    setLoadingModal(false);
    setShowProductModal(true);
  };

  const handleItemSave = async (item: any) => {
    try {
      // Toggle favorite status
      console.log('Toggling favorite for:', item.id);
      // You can implement favorite toggle logic here
    } catch (error) {
      console.error('Failed to toggle favorite:', error);
    }
  };

  const handleItemTryOn = async (item: any) => {
    try {
      console.log('Starting try-on for:', item.id);
      // Implement try-on logic similar to SearchScreen
    } catch (error) {
      console.error('Failed to start try-on:', error);
    }
  };

  const handleAddToWardrobe = async (item: any) => {
    try {
      console.log('Item already in wardrobe:', item.id);
      // This item is already in wardrobe, maybe show a message
    } catch (error) {
      console.error('Error:', error);
    }
  };

  const handleCategoryPress = (categoryId: string) => {
    setSelectedCategory(categoryId);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>
          Your Wardrobe
        </Text>
      </View>

      {/* Category Filter Buttons */}
      <View style={styles.categoryContainer}>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScrollContent}
        >
          {categoryOptions.map((category) => (
            <TouchableOpacity
              key={category.id}
              style={[
                styles.categoryButton,
                selectedCategory === category.id && styles.categoryButtonActive
              ]}
              onPress={() => handleCategoryPress(category.id)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.categoryButtonText,
                  selectedCategory === category.id && styles.categoryButtonTextActive
                ]}
              >
                {category.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Items Grid */}
      <ScrollView style={styles.itemsContainer} showsVerticalScrollIndicator={false}>
        {loading && (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>Loading items...</Text>
          </View>
        )}
        
        {!loading && filteredItems.length === 0 && (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No items found</Text>
            <Text style={styles.emptyText}>
              {wardrobeItems.length === 0 
                ? 'No items in your wardrobe yet. Add some items from search to get started!'
                : 'No items match the selected category.'
              }
            </Text>
            <Text style={styles.debugText}>
              Debug: {wardrobeItems.length} wardrobe items loaded
            </Text>
            <Text style={styles.debugText}>
              Selected category: {selectedCategory}
            </Text>
            <Text style={styles.debugText}>
              Display items: {displayItems.length}
            </Text>
            <Text style={styles.debugText}>
              Filtered items: {filteredItems.length}
            </Text>
          </View>
        )}
        
        {/* Items Grid */}
        <View style={styles.itemsGrid}>
            {filteredItems.map((item) => {
              const imageUri = (item as any).image || 
                             'https://via.placeholder.com/300x400';
              
              console.log('Rendering item:', {
                id: item.id,
                title: getItemName(item),
                imageUri,
                is_demo: (item as any).is_demo,
                category: (item as any).category
              });
              
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.itemCard}
                  onPress={() => handleItemPress(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.itemImageContainer}>
                    <Image 
                      source={{ uri: imageUri }} 
                      style={styles.itemImage}
                      onLoad={() => console.log('✅ Image loaded successfully:', getItemName(item))}
                      onError={(error) => console.log('❌ Image failed to load:', getItemName(item), error.nativeEvent.error)}
                    />
                    {((item as any).isFavorite || favorites.some(fav => fav.id === item.id)) && (
                      <View style={styles.favoriteIndicator}>
                        <Heart color="#FF3B30" size={12} fill="#FF3B30" />
                      </View>
                    )}
                  </View>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {getItemName(item)}
                    </Text>
                    <Text style={styles.itemBrand} numberOfLines={1}>
                      {getItemBrand(item)}
                    </Text>
                    <Text style={styles.itemPrice}>
                      {item.price || 'Price N/A'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        
        {/* Bottom safe area padding to prevent content from being blocked by tab navigation */}
        <View style={{ height: Math.max(insets.bottom, 16) + 80 }} />
      </ScrollView>

      {/* Product Preview Modal */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          onClose={() => {
            setShowProductModal(false);
            setSelectedProduct(null);
          }}
          product={selectedProduct}
          isSaved={favorites.some(fav => fav.id === selectedProduct.id)}
          onSave={() => handleItemSave(selectedProduct)}
          onTryOn={() => handleItemTryOn(selectedProduct)}
          onAddToWardrobe={() => handleAddToWardrobe(selectedProduct)}
          onShare={() => console.log('Share:', selectedProduct.id)}
        />
      )}

      {/* Fashion Loading Overlay */}
      <LoadingOverlay 
        visible={loadingModal} 
        message="Loading from wardrobe..." 
        size={44}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  
  // Header
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 0,
  },

  // Category Filter
  categoryContainer: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  categoryScrollContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  categoryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 25,
    backgroundColor: '#F3F3F3',
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryButtonActive: {
    backgroundColor: '#7928CA',
    borderColor: '#7928CA',
  },
  categoryButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#8E8E93',
  },
  categoryButtonTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  // Items Grid
  itemsContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  itemsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  itemCard: {
    width: (width - 56) / 2,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.background.off,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  itemImageContainer: {
    aspectRatio: 1,
    position: 'relative',
  },
  itemImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  favoriteIndicator: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    padding: 4,
  },
  itemInfo: {
    padding: 12,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 2,
  },
  itemBrand: {
    fontSize: 12,
    color: colors.text.secondary,
    marginBottom: 4,
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },

  // Loading and empty states
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: colors.text.secondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  debugText: {
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'center',
    fontFamily: 'monospace',
  },

  // Grouping styles (for brands and categories)
  groupsContainer: {
    gap: 24,
  },
  groupSection: {
    marginBottom: 16,
  },
  groupSectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
}); 