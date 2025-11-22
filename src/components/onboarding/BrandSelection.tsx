import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  SafeAreaView,
  TextInput,
  ActivityIndicator,
  Image,
  ScrollView,
} from 'react-native';
import { Search, ChevronLeft, AlertCircle } from 'lucide-react-native';
import { fetchBrands, Brand } from '../../lib/services/brandsService';

const { width, height } = Dimensions.get('window');

// 12 Featured brands - EXACT brands from mockup
const FEATURED_BRANDS = [
  'The North Face',
  'Lululemon',
  'Balmain',
  'New Balance',
  'Gucci',
  'Aritzia',
  'Stüssy',
  'Nike',
  'Diesel',
  'Burberry',
  'Tory Burch',
  'Zara',
];

// Exact positions - Maximum right edge utilization
const BRAND_POSITIONS: { [key: string]: { x: number; y: number; size: number } } = {
  // Row 1 - Top (more space below search bar)
  'The North Face': { x: 85, y: 65, size: 78 },
  'Lululemon': { x: 188, y: 75, size: 85 },
  'Balmain': { x: 328, y: 80, size: 95 },

  // Row 2
  'New Balance': { x: 78, y: 190, size: 72 },
  'Gucci': { x: 188, y: 200, size: 125 },  // Large center piece
  'Aritzia': { x: 333, y: 220, size: 68 },

  // Row 3
  'Stüssy': { x: 75, y: 355, size: 88 },
  'Nike': { x: 188, y: 365, size: 72 },
  'Diesel': { x: 331, y: 375, size: 75 },

  // Row 4 - Bottom
  'Burberry': { x: 80, y: 510, size: 72 },
  'Tory Burch': { x: 188, y: 530, size: 82 },
  'Zara': { x: 331, y: 545, size: 75 },
};

interface BrandWithPosition extends Brand {
  size: number;
  x: number;
  y: number;
}

interface BrandSelectionProps {
  onBrandsSelect: (brands: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
}

export default function BrandSelection({
  onBrandsSelect,
  onBack,
  onSkip,
}: BrandSelectionProps) {
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [allBrands, setAllBrands] = useState<BrandWithPosition[]>([]);
  const [displayBrands, setDisplayBrands] = useState<BrandWithPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(new Set());
  const [pressedBrandId, setPressedBrandId] = useState<string | null>(null);

  useEffect(() => {
    loadBrands();
  }, []);

  const loadBrands = async () => {
    try {
      setLoading(true);
      setError(null);

      const fetchedBrands = await fetchBrands();

      if (fetchedBrands.length === 0) {
        setError('No brands available');
        setLoading(false);
        return;
      }

      // Add positions to brands
      const positionedBrands = fetchedBrands.map(brand => {
        const brandName = brand['Brand Name'] ?? '';
        const pos = BRAND_POSITIONS[brandName] || { x: 0.5, y: 0.5, size: 65 };
        return { ...brand, ...pos };
      });

      setAllBrands(positionedBrands);

      // Initially show only featured brands
      const featured = positionedBrands.filter(b =>
        FEATURED_BRANDS.includes(b['Brand Name'] ?? '')
      );
      setDisplayBrands(featured);
      setLoading(false);
    } catch (err: any) {
      console.error('Error loading brands:', err);
      setError(err.message || 'Failed to load brands');
      setLoading(false);
    }
  };

  useEffect(() => {
    if (searchQuery.trim()) {
      const searchLower = searchQuery.toLowerCase();
      const matched = allBrands.filter(brand =>
        (brand['Brand Name']?.toLowerCase() ?? '').includes(searchLower) ||
        brand.category?.toLowerCase().includes(searchLower)
      );
      setDisplayBrands(matched);
    } else {
      const featured = allBrands.filter(b =>
        FEATURED_BRANDS.includes(b['Brand Name'] ?? '')
      );
      setDisplayBrands(featured);
    }
  }, [searchQuery, allBrands]);

  const handleBrandPress = (brandName: string) => {
    setSelectedBrands(prev => {
      if (prev.includes(brandName)) {
        return prev.filter(name => name !== brandName);
      } else {
        return [...prev, brandName];
      }
    });
  };

  const handleContinue = () => {
    onBrandsSelect(selectedBrands);
  };

  const renderBrand = (brand: BrandWithPosition, index: number) => {
    const brandName = brand['Brand Name'] ?? 'Brand';
    const isSelected = selectedBrands.includes(brandName);

    // Center searched brands vertically and make them larger
    const isSearching = searchQuery.trim() !== '';
    let posX = brand.x;
    let posY = brand.y;
    let bubbleSize = brand.size;

    if (isSearching) {
      // Center horizontally and stack vertically for search results
      posX = 188; // Center of screen
      posY = 100 + (index * 130); // Stack vertically with 130px spacing
      bubbleSize = 95; // Larger fixed size for search results (better visibility)
    }

    return (
      <View
        key={brandName}
        style={[
          styles.bubbleContainer,
          {
            left: posX - (bubbleSize / 2),
            top: posY - (bubbleSize / 2),
            width: bubbleSize,
            height: bubbleSize,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.bubble,
            isSelected && styles.bubbleSelected,
            { width: bubbleSize, height: bubbleSize, borderRadius: bubbleSize / 2 },
          ]}
          onPress={() => handleBrandPress(brandName)}
          onPressIn={() => setPressedBrandId(brandName)}
          onPressOut={() => setPressedBrandId(null)}
          activeOpacity={0.8}
        >
          {/* Logo or initial */}
          {brand['Public URL'] && !failedImageUrls.has(brand['Public URL']) ? (
            <Image
              source={{ uri: brand['Public URL'] }}
              style={{
                width: bubbleSize * 0.7,
                height: bubbleSize * 0.7,
                borderRadius: bubbleSize * 0.35,
              }}
              resizeMode="contain"
              onError={() => {
                setFailedImageUrls(prev => new Set([...prev, brand['Public URL']!]));
              }}
            />
          ) : (
            <Text
              style={[
                styles.brandInitial,
                isSelected && styles.brandInitialSelected,
                { fontSize: Math.max(bubbleSize * 0.35, 18) },
              ]}
            >
              {(brandName ?? 'B').charAt(0)}
            </Text>
          )}

          {/* Checkmark when selected */}
          {isSelected && (
            <View style={styles.checkmark}>
              <Text style={styles.checkmarkText}>✓</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Tooltip on press */}
        {pressedBrandId === brandName && (
          <View style={styles.tooltip}>
            <Text style={styles.tooltipText}>
              {brandName}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <ChevronLeft size={24} color="#6B7280" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Choose Your Brands</Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Search size={20} color="#6B7280" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search brands..."
          placeholderTextColor="#9CA3AF"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>

      {/* Loading State */}
      {loading && (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#7928CA" />
          <Text style={styles.loadingText}>Loading brands...</Text>
        </View>
      )}

      {/* Error State */}
      {error && !loading && (
        <View style={styles.centerContainer}>
          <AlertCircle size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadBrands}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Brands Container */}
      {!loading && !error && (
        <ScrollView style={styles.brandsScrollContainer} scrollEnabled={true}>
          <View style={styles.brandsContainer}>
            {displayBrands.map((brand, index) => renderBrand(brand, index))}
          </View>
        </ScrollView>
      )}

      {/* Bottom Section */}
      <View style={styles.bottomSection}>
        {selectedBrands.length > 0 && (
          <Text style={styles.selectionCount}>
            {selectedBrands.length} brand{selectedBrands.length !== 1 ? 's' : ''} selected
          </Text>
        )}
        <TouchableOpacity
          style={[
            styles.continueBtn,
            selectedBrands.length === 0 && styles.continueBtnDisabled,
          ]}
          onPress={handleContinue}
          disabled={selectedBrands.length === 0}
        >
          <Text
            style={[
              styles.continueBtnText,
              selectedBrands.length === 0 && styles.continueBtnTextDisabled,
            ]}
          >
            {selectedBrands.length > 0 ? 'Continue' : 'Select brands to continue'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FAFAFA',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  backBtn: {
    padding: 8,
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: '#1C1C1E',
    flex: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#1F2937',
  },
  brandsScrollContainer: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  brandsContainer: {
    position: 'relative',
    width: '100%',
    minHeight: 650,
    marginHorizontal: 0,
    marginVertical: 8,
    paddingHorizontal: 8,
  },
  bubbleContainer: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#D1D5DB',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
  },
  bubbleSelected: {
    backgroundColor: '#F0F0F0',
    borderColor: '#7928CA',
    borderWidth: 3,
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  brandInitial: {
    fontWeight: '700',
    color: '#374151',
    textAlign: 'center',
  },
  brandInitialSelected: {
    color: '#7928CA',
  },
  checkmark: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#7928CA',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  checkmarkText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  tooltip: {
    position: 'absolute',
    top: -35,
    paddingHorizontal: 4,
    paddingVertical: 4,
    zIndex: 100,
    alignItems: 'center',
  },
  tooltipText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
    backgroundColor: 'transparent',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
  },
  errorText: {
    marginTop: 12,
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 20,
    backgroundColor: '#7928CA',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  bottomSection: {
    backgroundColor: '#FAFAFA',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  selectionCount: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7928CA',
    textAlign: 'center',
    marginBottom: 12,
  },
  continueBtn: {
    backgroundColor: '#7928CA',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    shadowColor: '#7928CA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  continueBtnDisabled: {
    backgroundColor: '#E5E7EB',
    shadowOpacity: 0,
  },
  continueBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  continueBtnTextDisabled: {
    color: '#9CA3AF',
  },
});
