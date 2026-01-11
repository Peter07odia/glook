import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import {
  Heart,
} from 'lucide-react-native';

import { colors } from '../../constants/colors';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { useAuth } from '../../contexts/AuthContext';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { LoadingOverlay } from '../ui/FashionLoader';
import { CategoryEditModal } from '../ui/CategoryEditModal';
import { AddItemCard } from '../ui/AddItemCard';
import { CategoryType } from '../../types/fashion';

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

const enableVerboseLogging = __DEV__ && process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';
const verboseLog = (...args: any[]) => {
  if (enableVerboseLogging) {
    console.log(...args);
  }
};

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
  const [refreshing, setRefreshing] = useState(false);
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [selectedItemForEdit, setSelectedItemForEdit] = useState<any>(null);
  const [isUpdatingCategory, setIsUpdatingCategory] = useState(false); // Prevent reload during category update

  useEffect(() => {
    loadItems();
  }, []);

  // Reload when screen comes into focus (in case items were added from search)
  // BUT skip if we're in the middle of a category update
  useFocusEffect(
    React.useCallback(() => {
      if (!isUpdatingCategory) {
        loadItems();
      } else {
        verboseLog('⏭️ Skipping auto-reload during category update');
      }
    }, [authUser?.id, isUpdatingCategory])
  );


  const loadItems = async () => {
    try {
      setLoading(true);
      if (enableVerboseLogging) {
        verboseLog('🔄 Loading wardrobe items from Supabase...');
      }
      
      if (!authUser?.id) {
        if (enableVerboseLogging) {
          verboseLog('No authenticated user, loading empty wardrobe');
        }
        setWardrobeItems([]);
        setLoading(false);
        return;
      }

      // Load wardrobe items from Supabase
      const items = await searchItemToWardrobeService.getWardrobeItems(authUser.id);
      
      if (enableVerboseLogging) {
        verboseLog('📦 Loaded wardrobe data from Supabase:', {
          wardrobeItems: items.length
        });
      }
      
      // Convert to format expected by the UI
      const formattedItems = items.map(item => {
        const sourceType = (item as any).style_attributes?.source_type;
        const preferredImage = item.flat_lay_url || item.image_url;
        const flatLayStatus = item.flat_lay_processing_status
          || (sourceType === 'user_upload' && !item.flat_lay_url ? 'processing' : undefined);

        const formatted = {
          id: item.id,
          title: item.name,
          name: item.name,
          image: preferredImage,
          originalImage: item.image_url,
          flatLayImage: item.flat_lay_url,
          flatLayStatus,
          price: item.price ? `$${item.price.toFixed(2)}` : 'Price N/A',
          brand: item.brand || 'Unknown Brand',
          category_type: item.category_type, // Include the actual category from database
          category: item.category_type // Also set category for compatibility
        };

        // Debug log to verify categories are being loaded
        if (item.category_type && enableVerboseLogging) {
          verboseLog(`📋 Item "${item.name}" has category: ${item.category_type}`);
        }

        return formatted;
      });

      setWardrobeItems(formattedItems as any);
      
    } catch (error) {
      if (enableVerboseLogging) {
        console.error('Failed to load wardrobe items from Supabase:', error);
      }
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
        const itemCategory = (item as any).category_type || (item as any).category;

        // First priority: Use actual category_type from database
        if (itemCategory) {
          // Map 'footwear' to 'shoes' for tab matching
          const normalizedCategory = itemCategory === 'footwear' ? 'shoes' : itemCategory;

          // Also check if selectedCategory is 'shoes' which maps to 'footwear'
          const normalizedSelected = selectedCategory === 'shoes' ? 'footwear' : selectedCategory;

          const matches = normalizedCategory === selectedCategory || itemCategory === normalizedSelected;

          // Debug: Log filtering decision
          verboseLog(`🔍 Filtering "${getItemName(item)}": category="${itemCategory}", tab="${selectedCategory}", matches=${matches}`);

          return matches;
        }

        // Fallback: Infer from item name (for sample data without category_type)
        const itemName = getItemName(item);
        const inferredCategory = inferCategory(itemName);
        verboseLog(`🔍 Fallback filtering "${itemName}": inferred="${inferredCategory}", tab="${selectedCategory}"`);
        return inferredCategory === selectedCategory;
      });

  const handleItemPress = async (item: any) => {
    verboseLog('Selected wardrobe item:', item.id);
    
    setLoadingModal(true);
    
    // Convert wardrobe item to the format expected by ProductPreviewModal
    const modalProduct = {
      id: item.id,
      title: item.title || item.name,
      brand: item.brand || 'Unknown Brand',
      price: item.price || 'Price N/A',
      originalPrice: item.originalPrice,
      image: item.flatLayImage || item.image || (item.images && item.images[0]) || 'https://via.placeholder.com/300x400',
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
      verboseLog('Toggling favorite for:', item.id);
      // You can implement favorite toggle logic here
    } catch (error) {
      console.error('Failed to toggle favorite:', error);
    }
  };

  const handleItemTryOn = async (item: any) => {
    try {
      verboseLog('Starting try-on for:', item.id);
      // Implement try-on logic similar to SearchScreen
    } catch (error) {
      console.error('Failed to start try-on:', error);
    }
  };

  const handleAddToWardrobe = async (item: any) => {
    try {
      verboseLog('Item already in wardrobe:', item.id);
      // This item is already in wardrobe, maybe show a message
    } catch (error) {
      console.error('Error:', error);
    }
  };

  const handleCategoryPress = (categoryId: string) => {
    setSelectedCategory(categoryId);
  };

  // Pull-to-refresh handler
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadItems();
      verboseLog('✅ Wardrobe items refreshed via pull-to-refresh');
    } catch (error) {
      console.error('❌ Error refreshing wardrobe:', error);
    } finally {
      setRefreshing(false);
    }
  };

  // Long-press handler to edit item category
  const handleItemLongPress = (item: any) => {
    verboseLog('📝 Long-press detected, opening category editor for:', item.id);
    setSelectedItemForEdit(item);
    setIsEditModalVisible(true);
  };

  // Category update success handler
  const handleCategoryUpdateSuccess = async (newCategory: CategoryType) => {
    verboseLog('✅ Category updated successfully to:', newCategory);

    // Set flag to prevent useFocusEffect from interfering
    setIsUpdatingCategory(true);

    // Update the local item immediately for instant feedback
    if (selectedItemForEdit) {
      const updatedItems = wardrobeItems.map(item =>
        item.id === selectedItemForEdit.id
          ? { ...item, category_type: newCategory, category: newCategory }
          : item
      );
      setWardrobeItems(updatedItems);
      verboseLog('🔄 Updated item category locally for instant UI update');
    }

    setIsEditModalVisible(false);
    setSelectedItemForEdit(null);

    // Switch to the new category tab to show the item in its new location
    // Map database category to tab category (footwear -> shoes)
    const tabCategory = newCategory === 'footwear' ? 'shoes' : newCategory;
    setSelectedCategory(tabCategory);
    verboseLog(`📍 Switched to ${tabCategory} tab to show relocated item`);

    // Wait longer for database update to propagate before reloading
    // This prevents the "item comes back" issue
    setTimeout(async () => {
      verboseLog('🔄 Reloading wardrobe items from database...');
      await loadItems();
      verboseLog('✅ Wardrobe reload complete');

      // Clear the flag to allow normal auto-reloads again
      setIsUpdatingCategory(false);
    }, 1500);
  };

  // Delete item handler
  const handleDeleteItem = async () => {
    if (!selectedItemForEdit || !authUser?.id) {
      return;
    }

    verboseLog('🗑️ Deleting item from wardrobe:', selectedItemForEdit.id);

    // Set flag to prevent auto-reload during deletion
    setIsUpdatingCategory(true);

    try {
      // Remove item from local state immediately for instant feedback
      const updatedItems = wardrobeItems.filter(item => item.id !== selectedItemForEdit.id);
      setWardrobeItems(updatedItems);
      verboseLog('🔄 Removed item from local state for instant UI update');

      // Remove from database
      const success = await searchItemToWardrobeService.removeFromWardrobe(
        authUser.id,
        selectedItemForEdit.id
      );

      if (success) {
        verboseLog('✅ Item deleted successfully from database');
      } else {
        console.error('❌ Failed to delete item from database');
        // Reload to revert on failure
        await loadItems();
      }
    } catch (error) {
      console.error('❌ Error deleting item:', error);
      // Reload to revert on error
      await loadItems();
    } finally {
      setIsEditModalVisible(false);
      setSelectedItemForEdit(null);
      setIsUpdatingCategory(false);
    }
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
      <ScrollView
        style={styles.itemsContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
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
            <AddItemCard
              onItemAdded={loadItems}
              style={styles.addItemTile}
            />
            {filteredItems.map((item) => {
              const imageUri = (item as any).flatLayImage || (item as any).image || 
                             'https://via.placeholder.com/300x400';
              
              verboseLog('Rendering item:', {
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
                  onLongPress={() => handleItemLongPress(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.itemImageContainer}>
                    <Image
                      source={{ uri: imageUri }}
                      style={styles.itemImage}
                      onLoad={() => verboseLog('✅ Image loaded successfully:', getItemName(item), {
                        usingFlatlay: !!(item as any).flatLayImage,
                        flatLayStatus: (item as any).flatLayStatus
                      })}
                      onError={(error) => verboseLog('❌ Image failed to load:', getItemName(item), error.nativeEvent.error)}
                    />
                    {((item as any).isFavorite || favorites.some(fav => fav.id === item.id)) && (
                      <View style={styles.favoriteIndicator}>
                        <Heart color="#FF3B30" size={12} fill="#FF3B30" />
                      </View>
                    )}

                    {/* Item info overlay with gradient background */}
                    <LinearGradient
                      colors={['transparent', 'rgba(0,0,0,0.8)']}
                      style={styles.itemInfoGradient}
                    >
                      <View style={styles.itemInfo}>
                        <Text style={styles.itemName} numberOfLines={1}>
                          {getItemName(item)}
                        </Text>
                        <Text style={styles.itemBrand} numberOfLines={1}>
                          {getItemBrand(item)}
                        </Text>
                      </View>
                    </LinearGradient>

                    {item.flatLayStatus === 'processing' && (
                      <BlurView
                        intensity={22}
                        tint="light"
                        style={styles.processingOverlay}
                        pointerEvents="none"
                      >
                        <ActivityIndicator color={colors.primary} />
                        <Text style={styles.processingText}>Creating flat lay...</Text>
                      </BlurView>
                    )}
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
          onShare={() => verboseLog('Share:', selectedProduct.id)}
        />
      )}

      {/* Fashion Loading Overlay */}
      <LoadingOverlay
        visible={loadingModal}
        message="Loading from wardrobe..."
        size={44}
      />

      {/* Category Edit Modal */}
      {selectedItemForEdit && (
        <CategoryEditModal
          visible={isEditModalVisible}
          onClose={() => {
            setIsEditModalVisible(false);
            setSelectedItemForEdit(null);
          }}
          itemId={selectedItemForEdit.id}
          currentCategory={(selectedItemForEdit.category_type || selectedItemForEdit.category || 'accessories') as CategoryType}
          userId={authUser?.id || ''}
          onSuccess={handleCategoryUpdateSuccess}
          onDelete={handleDeleteItem}
        />
      )}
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
  addItemTile: {
    width: (width - 56) / 2,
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
    aspectRatio: 0.7, // Taller container (portrait orientation like fashion catalogs)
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
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12,
    padding: 4,
  },
  itemInfoGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 24,
    paddingBottom: 12,
    paddingHorizontal: 12,
  },
  itemInfo: {
    // Removed padding as it's now handled by the gradient container
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  itemBrand: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
    marginBottom: 4,
  },
  processingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
    paddingHorizontal: 8,
  },
  processingText: {
    marginTop: 6,
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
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
