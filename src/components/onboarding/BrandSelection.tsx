import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  SafeAreaView,
  TextInput,
  ScrollView,
  Animated,
  Easing,
} from 'react-native';
import { Search, ChevronLeft } from 'lucide-react-native';

const { width, height } = Dimensions.get('window');

interface BrandSelectionProps {
  onBrandsSelect: (brands: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
}

// Popular fashion brands with their positions for floating animation
// Positions are calculated as percentages of screen width/height for responsiveness
const popularBrands = [
  { id: 'nike', name: 'Nike', category: 'Athletic', size: 60, x: 0.12, y: 0.1 },
  { id: 'adidas', name: 'Adidas', category: 'Athletic', size: 65, x: 0.5, y: 0.18 },
  { id: 'zara', name: 'Zara', category: 'Fashion', size: 55, x: 0.8, y: 0.12 },
  { id: 'hm', name: 'H&M', category: 'Fast Fashion', size: 50, x: 0.2, y: 0.28 },
  { id: 'uniqlo', name: 'Uniqlo', category: 'Basics', size: 58, x: 0.7, y: 0.32 },
  { id: 'gucci', name: 'Gucci', category: 'Luxury', size: 70, x: 0.38, y: 0.42 },
  { id: 'prada', name: 'Prada', category: 'Luxury', size: 62, x: 0.1, y: 0.48 },
  { id: 'louis-vuitton', name: 'LV', category: 'Luxury', size: 68, x: 0.63, y: 0.52 },
  { id: 'chanel', name: 'Chanel', category: 'Luxury', size: 64, x: 0.8, y: 0.42 },
  { id: 'versace', name: 'Versace', category: 'Luxury', size: 56, x: 0.25, y: 0.58 },
  { id: 'balenciaga', name: 'Balenciaga', category: 'Designer', size: 60, x: 0.75, y: 0.62 },
  { id: 'off-white', name: 'Off-White', category: 'Streetwear', size: 54, x: 0.45, y: 0.65 },
  { id: 'supreme', name: 'Supreme', category: 'Streetwear', size: 52, x: 0.15, y: 0.68 },
  { id: 'stone-island', name: 'Stone Island', category: 'Streetwear', size: 58, x: 0.65, y: 0.72 },
  { id: 'ralph-lauren', name: 'Ralph Lauren', category: 'Classic', size: 62, x: 0.35, y: 0.75 },
  { id: 'tommy-hilfiger', name: 'Tommy', category: 'Classic', size: 56, x: 0.8, y: 0.78 },
  { id: 'calvin-klein', name: 'CK', category: 'Modern', size: 54, x: 0.2, y: 0.82 },
  { id: 'levi', name: "Levi's", category: 'Denim', size: 58, x: 0.55, y: 0.85 },
];

export default function BrandSelection({ onBrandsSelect, onBack, onSkip }: BrandSelectionProps) {
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredBrands, setFilteredBrands] = useState(popularBrands);

  // Animation refs for each brand bubble
  const floatingAnimations = useRef(
    popularBrands.map(() => new Animated.Value(0))
  ).current;

  const burstAnimations = useRef(
    popularBrands.map(() => ({
      scale: new Animated.Value(1),
      opacity: new Animated.Value(0.8),
    }))
  ).current;

  // Start floating animations
  useEffect(() => {
    const animations = floatingAnimations.map((anim, index) => {
      return Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 1,
            duration: 3000 + (index * 200), // Stagger the animations
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 3000 + (index * 200),
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
    });

    animations.forEach(animation => animation.start());

    return () => {
      animations.forEach(animation => animation.stop());
    };
  }, [floatingAnimations]);

  useEffect(() => {
    let filtered = popularBrands;

    // Filter by search query
    if (searchQuery.trim()) {
      filtered = filtered.filter(brand =>
        brand.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    setFilteredBrands(filtered);
  }, [searchQuery]);

  const handleBrandToggle = (brandId: string, index: number) => {
    // Burst animation on tap
    const burst = burstAnimations[index];

    Animated.parallel([
      Animated.sequence([
        Animated.timing(burst.scale, {
          toValue: 1.3,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(burst.scale, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(burst.opacity, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(burst.opacity, {
          toValue: 0.8,
          duration: 150,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    setSelectedBrands(prev => {
      if (prev.includes(brandId)) {
        return prev.filter(id => id !== brandId);
      } else {
        return [...prev, brandId];
      }
    });
  };

  const handleContinue = () => {
    onBrandsSelect(selectedBrands);
  };

  const renderFloatingBubble = (brand: typeof popularBrands[0], index: number) => {
    const isSelected = selectedBrands.includes(brand.id);
    const isVisible = filteredBrands.includes(brand);

    if (!isVisible) return null;

    const floatingY = floatingAnimations[index].interpolate({
      inputRange: [0, 1],
      outputRange: [0, -15], // Float up and down 15 points
    });

    const rotateZ = floatingAnimations[index].interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '5deg'], // Slight rotation
    });

    return (
      <Animated.View
        key={brand.id}
        style={[
          styles.floatingBubble,
          {
            left: (width - 40) * brand.x, // Account for padding
            top: height * 0.8 * brand.y, // Use available height
            width: brand.size,
            height: brand.size,
            transform: [
              { translateY: floatingY },
              { rotate: rotateZ },
              { scale: burstAnimations[index].scale },
            ],
            opacity: burstAnimations[index].opacity,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.bubble,
            isSelected && styles.selectedBubble,
            { width: brand.size, height: brand.size, borderRadius: brand.size / 2 },
          ]}
          onPress={() => handleBrandToggle(brand.id, index)}
          activeOpacity={0.8}
        >
          {/* Brand initial/logo */}
          <Text style={[
            styles.bubbleText,
            isSelected && styles.selectedBubbleText,
            { fontSize: Math.max(brand.size * 0.3, 14) },
          ]}>
            {brand.name.charAt(0)}
          </Text>

          {/* Selection indicator */}
          {isSelected && (
            <View style={styles.bubbleSelection}>
              <Text style={styles.selectionCheck}>✓</Text>
            </View>
          )}

          {/* Ripple effect on selection */}
          {isSelected && (
            <View style={[
              styles.rippleEffect,
              { width: brand.size + 20, height: brand.size + 20, borderRadius: (brand.size + 20) / 2 },
            ]} />
          )}
        </TouchableOpacity>

        {/* Brand name label */}
        <View style={styles.brandLabel}>
          <Text style={styles.brandLabelText} numberOfLines={1}>
            {brand.name}
          </Text>
        </View>
      </Animated.View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Fixed Header */}
      <View style={styles.fixedHeader}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
          <ChevronLeft size={24} color="#6B7280" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Choose Your Brands</Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputContainer}>
          <Search size={20} color="#6B7280" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search brands..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {/* Floating Bubbles Container */}
      <ScrollView
        style={styles.bubblesScrollContainer}
        contentContainerStyle={styles.bubblesContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.bubblesPlayground}>
          {popularBrands.map((brand, index) => renderFloatingBubble(brand, index))}
        </View>
      </ScrollView>

      {/* Fixed Bottom Section */}
      <View style={styles.bottomSection}>
        {/* Selection Count */}
        {selectedBrands.length > 0 && (
          <View style={styles.selectionCounter}>
            <Text style={styles.counterText}>
              {selectedBrands.length} brand{selectedBrands.length !== 1 ? 's' : ''} selected
            </Text>
          </View>
        )}

        {/* Continue Button */}
        <TouchableOpacity
          style={[
            styles.continueButton,
            selectedBrands.length === 0 && styles.disabledButton,
          ]}
          onPress={handleContinue}
          disabled={selectedBrands.length === 0}
        >
          <Text style={[
            styles.continueButtonText,
            selectedBrands.length === 0 && styles.disabledButtonText,
          ]}>
            {selectedBrands.length > 0 ? 'Continue' : 'Tap brands to select'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  // Fixed Header
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    zIndex: 10,
  },
  backButton: {
    padding: 8,
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1C1C1E',
    flex: 1,
  },
  // Search
  searchContainer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchIcon: {
    marginRight: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#1F2937',
  },
  // Floating Bubbles
  bubblesScrollContainer: {
    flex: 1,
  },
  bubblesContainer: {
    flexGrow: 1,
  },
  bubblesPlayground: {
    position: 'relative',
    minHeight: height * 0.8, // Ensure enough space for bubbles
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  floatingBubble: {
    position: 'absolute',
    alignItems: 'center',
  },
  bubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 8,
  },
  selectedBubble: {
    backgroundColor: '#7928CA',
    borderColor: '#5E17EB',
    shadowColor: '#7928CA',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 12,
  },
  bubbleText: {
    fontWeight: 'bold',
    color: '#6B7280',
    textAlign: 'center',
  },
  selectedBubbleText: {
    color: '#FFFFFF',
  },
  bubbleSelection: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#7928CA',
  },
  selectionCheck: {
    color: '#7928CA',
    fontSize: 12,
    fontWeight: 'bold',
  },
  rippleEffect: {
    position: 'absolute',
    backgroundColor: 'rgba(121, 40, 202, 0.2)',
    borderRadius: 50,
    zIndex: -1,
  },
  brandLabel: {
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 8,
    minWidth: 60,
    alignItems: 'center',
  },
  brandLabelText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
  },
  // Bottom Section
  bottomSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 34, // Extra space for safe area
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  selectionCounter: {
    alignItems: 'center',
    marginBottom: 16,
  },
  counterText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#7928CA',
  },
  continueButton: {
    backgroundColor: '#7928CA',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#7928CA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  disabledButton: {
    backgroundColor: '#E5E7EB',
    shadowColor: 'transparent',
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  disabledButtonText: {
    color: '#9CA3AF',
  },
});