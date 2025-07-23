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
  Shirt,
  Package,
  Sparkles,
} from 'lucide-react-native';

import { colors } from '../../constants/colors';
import { fashionItemService, FashionItem, Category } from '../../services/fashionItemService';
import { wardrobeService, WardrobeItem } from '../../services/wardrobeService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { LoadingOverlay } from '../ui/FashionLoader';

const { width } = Dimensions.get('window');

// Default categories for fallback
const defaultCategories = [
  { id: 'all', label: 'All items' },
  { id: 'tops', label: 'Tops' },
  { id: 'bottoms', label: 'Bottoms' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'outerwear', label: 'Outerwear' },
  { id: 'footwear', label: 'Footwear' },
  { id: 'accessory', label: 'Accessory' },
];

// Sample wardrobe items - will connect to real data later
const sampleWardrobeItems = [
  {
    id: 'item-1',
    name: 'Classic White T-Shirt',
    category: 'tops',
    price: 29.99,
    brand: 'Fashion Co.',
    image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-15',
  },
  {
    id: 'item-2',
    name: 'Blue Denim Jeans',
    category: 'bottoms',
    price: 79.99,
    brand: 'Denim Brand',
    image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-14',
  },
  {
    id: 'item-3',
    name: 'Black Leather Jacket',
    category: 'outerwear',
    price: 199.99,
    brand: 'Premium Leather',
    image: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-13',
  },
  {
    id: 'item-4',
    name: 'White Sneakers',
    category: 'footwear',
    price: 89.99,
    brand: 'Sport Brand',
    image: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-12',
  },
  {
    id: 'item-5',
    name: 'Red Summer Dress',
    category: 'dresses',
    price: 49.99,
    brand: 'Summer Co.',
    image: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?w=300&h=400&fit=crop',
    isFavorite: true,
    dateAdded: '2024-01-11',
  },
  {
    id: 'item-6',
    name: 'Gold Necklace',
    category: 'accessory',
    price: 79.99,
    brand: 'Jewelry Co.',
    image: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=300&h=400&fit=crop',
    isFavorite: false,
    dateAdded: '2024-01-10',
  },
];

export default function WardrobeScreen() {
  const insets = useSafeAreaInsets();
  const { user: authUser, isAuthenticated } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [fashionItems, setFashionItems] = useState<FashionItem[]>([]);
  const [wardrobeItems, setWardrobeItems] = useState<WardrobeItem[]>([]);
  const [favorites, setFavorites] = useState<FashionItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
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
        price: item.price,
        brand: item.brand
      }));
      
      setWardrobeItems(formattedItems as any);
      
      // Also load categories for filtering
      try {
        const cats = await fashionItemService.getCategories();
        setCategories(cats);
      } catch (error) {
        console.log('Categories not available, using defaults');
        setCategories([]);
      }
      
    } catch (error) {
      console.error('Failed to load wardrobe items from Supabase:', error);
      // Fallback to empty data
      setWardrobeItems([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  };

  // Create category options from database categories
  const categoryOptions = categories.length > 0 
    ? [
        { id: 'all', label: 'All items' },
        ...categories.map(cat => ({ id: cat.name, label: cat.name.charAt(0).toUpperCase() + cat.name.slice(1) }))
      ]
    : defaultCategories;

  // Use wardrobe items if available, otherwise fallback to sample
  const displayItems = wardrobeItems.length > 0 ? wardrobeItems : sampleWardrobeItems;
  
  // Filter items based on selected category (for now, show all items since wardrobe items don't have categories yet)
  const filteredItems = selectedCategory === 'all' 
    ? displayItems
    : displayItems.filter(item => {
        // For sample items, use the category field
        return (item as any).category === selectedCategory;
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
              Debug: {wardrobeItems.length} wardrobe items, {categories.length} categories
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
        
        <View style={styles.itemsGrid}>
          {filteredItems.map((item) => {
            const imageUri = (item as any).image || 
                           (item.images && item.images[0]) || 
                           'https://via.placeholder.com/300x400';
            
            console.log('Rendering item:', {
              id: item.id,
              title: item.title || item.name,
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
                    onLoad={() => console.log('✅ Image loaded successfully:', item.name)}
                    onError={(error) => console.log('❌ Image failed to load:', item.name, error.nativeEvent.error)}
                  />
                {((item as any).isFavorite || favorites.some(fav => fav.id === item.id)) && (
                  <View style={styles.favoriteIndicator}>
                    <Heart color="#FF3B30" size={12} fill="#FF3B30" />
                  </View>
                )}
              </View>
              <View style={styles.itemInfo}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {item.title || item.name}
                </Text>
                <Text style={styles.itemBrand} numberOfLines={1}>
                  {item.brand || 'Unknown Brand'}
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
}); 