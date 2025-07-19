import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Dimensions,
  Modal,
} from 'react-native';
import { 
  Filter, 
  X, 
  ChevronDown, 
  TrendingUp, 
  DollarSign,
  Clock,
  Star 
} from 'lucide-react-native';
import { AppText, Heading } from './Typography';
import { Button } from './Button';
import { colors } from '../../constants/colors';
// Note: Using custom slider implementation for better React Native compatibility

const { width } = Dimensions.get('window');

interface PriceRange {
  min: number;
  max: number;
}

interface SearchFiltersState {
  priceRange: PriceRange;
  selectedBrands: string[];
  selectedCategories: string[];
  sortBy: 'relevance' | 'price_low' | 'price_high' | 'newest' | 'rating' | 'popularity';
  availability: 'all' | 'in_stock' | 'on_sale';
  rating: number;
}

interface SearchFiltersProps {
  visible: boolean;
  onClose: () => void;
  onApplyFilters: (filters: SearchFiltersState) => void;
  currentFilters: SearchFiltersState;
  resultCount?: number;
}

const POPULAR_BRANDS = [
  'Zara', 'H&M', 'Nike', 'Adidas', 'Uniqlo', 'ASOS', 
  'Gap', 'Levi\'s', 'Calvin Klein', 'Tommy Hilfiger',
  'Nordstrom', 'Macy\'s', 'Target', 'Old Navy'
];

const CATEGORIES = [
  'Dresses', 'Tops', 'Bottoms', 'Shoes', 'Accessories',
  'Outerwear', 'Activewear', 'Swimwear', 'Lingerie', 'Bags'
];

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Most Relevant', icon: Star },
  { value: 'popularity', label: 'Most Popular', icon: TrendingUp },
  { value: 'price_low', label: 'Price: Low to High', icon: DollarSign },
  { value: 'price_high', label: 'Price: High to Low', icon: DollarSign },
  { value: 'newest', label: 'Newest First', icon: Clock },
  { value: 'rating', label: 'Highest Rated', icon: Star },
];

export default function SearchFilters({
  visible,
  onClose,
  onApplyFilters,
  currentFilters,
  resultCount,
}: SearchFiltersProps) {
  const [filters, setFilters] = useState<SearchFiltersState>(currentFilters);
  const [activeSection, setActiveSection] = useState<string | null>(null);

  const updateFilters = (updates: Partial<SearchFiltersState>) => {
    setFilters(prev => ({ ...prev, ...updates }));
  };

  const toggleBrand = (brand: string) => {
    const newBrands = filters.selectedBrands.includes(brand)
      ? filters.selectedBrands.filter(b => b !== brand)
      : [...filters.selectedBrands, brand];
    updateFilters({ selectedBrands: newBrands });
  };

  const toggleCategory = (category: string) => {
    const newCategories = filters.selectedCategories.includes(category)
      ? filters.selectedCategories.filter(c => c !== category)
      : [...filters.selectedCategories, category];
    updateFilters({ selectedCategories: newCategories });
  };

  const resetFilters = () => {
    setFilters({
      priceRange: { min: 0, max: 500 },
      selectedBrands: [],
      selectedCategories: [],
      sortBy: 'relevance',
      availability: 'all',
      rating: 0,
    });
  };

  const applyFilters = () => {
    onApplyFilters(filters);
    onClose();
  };

  const getActiveFiltersCount = () => {
    let count = 0;
    if (filters.selectedBrands.length > 0) count++;
    if (filters.selectedCategories.length > 0) count++;
    if (filters.priceRange.min > 0 || filters.priceRange.max < 500) count++;
    if (filters.sortBy !== 'relevance') count++;
    if (filters.availability !== 'all') count++;
    if (filters.rating > 0) count++;
    return count;
  };

  const renderSection = (title: string, content: React.ReactNode, sectionKey: string) => (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={() => setActiveSection(activeSection === sectionKey ? null : sectionKey)}
      >
        <AppText variant="subtitle" style={styles.sectionTitle}>
          {title}
        </AppText>
        <ChevronDown
          size={20}
          color={colors.text.secondary}
          style={[
            styles.chevron,
            activeSection === sectionKey && styles.chevronExpanded
          ]}
        />
      </TouchableOpacity>
      {activeSection === sectionKey && (
        <View style={styles.sectionContent}>
          {content}
        </View>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Heading level={3} style={styles.title}>
              Filters
            </Heading>
            {getActiveFiltersCount() > 0 && (
              <View style={styles.filterBadge}>
                <AppText variant="tiny" style={styles.filterBadgeText}>
                  {getActiveFiltersCount()}
                </AppText>
              </View>
            )}
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <X size={24} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          {/* Sort Options */}
          {renderSection(
            'Sort By',
            <View style={styles.sortOptions}>
              {SORT_OPTIONS.map((option) => {
                const IconComponent = option.icon;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[
                      styles.sortOption,
                      filters.sortBy === option.value && styles.sortOptionActive
                    ]}
                    onPress={() => updateFilters({ sortBy: option.value as any })}
                  >
                    <IconComponent
                      size={16}
                      color={filters.sortBy === option.value ? '#7928CA' : colors.text.secondary}
                    />
                    <AppText
                      variant="body"
                      style={[
                        styles.sortOptionText,
                        filters.sortBy === option.value && styles.sortOptionTextActive
                      ]}
                    >
                      {option.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>,
            'sort'
          )}

          {/* Price Range */}
          {renderSection(
            `Price Range: $${filters.priceRange.min} - $${filters.priceRange.max}`,
            <View style={styles.priceRange}>
              <View style={styles.priceInputContainer}>
                <View style={styles.priceInput}>
                  <AppText variant="small" color="secondary">Min Price</AppText>
                  <View style={styles.priceButtonContainer}>
                    {[0, 25, 50, 100, 200].map(price => (
                      <TouchableOpacity
                        key={price}
                        style={[
                          styles.priceButton,
                          filters.priceRange.min === price && styles.priceButtonActive
                        ]}
                        onPress={() => updateFilters({ 
                          priceRange: { ...filters.priceRange, min: price } 
                        })}
                      >
                        <AppText 
                          variant="tiny" 
                          style={[
                            styles.priceButtonText,
                            filters.priceRange.min === price && styles.priceButtonTextActive
                          ]}
                        >
                          ${price}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                <View style={styles.priceInput}>
                  <AppText variant="small" color="secondary">Max Price</AppText>
                  <View style={styles.priceButtonContainer}>
                    {[100, 200, 500, 1000, 9999].map(price => (
                      <TouchableOpacity
                        key={price}
                        style={[
                          styles.priceButton,
                          filters.priceRange.max === price && styles.priceButtonActive
                        ]}
                        onPress={() => updateFilters({ 
                          priceRange: { ...filters.priceRange, max: price } 
                        })}
                      >
                        <AppText 
                          variant="tiny" 
                          style={[
                            styles.priceButtonText,
                            filters.priceRange.max === price && styles.priceButtonTextActive
                          ]}
                        >
                          {price === 9999 ? 'Any' : `$${price}`}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </View>,
            'price'
          )}

          {/* Brands */}
          {renderSection(
            `Brands${filters.selectedBrands.length > 0 ? ` (${filters.selectedBrands.length})` : ''}`,
            <View style={styles.chipContainer}>
              {POPULAR_BRANDS.map((brand) => (
                <TouchableOpacity
                  key={brand}
                  style={[
                    styles.chip,
                    filters.selectedBrands.includes(brand) && styles.chipActive
                  ]}
                  onPress={() => toggleBrand(brand)}
                >
                  <AppText
                    variant="small"
                    style={[
                      styles.chipText,
                      filters.selectedBrands.includes(brand) && styles.chipTextActive
                    ]}
                  >
                    {brand}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>,
            'brands'
          )}

          {/* Categories */}
          {renderSection(
            `Categories${filters.selectedCategories.length > 0 ? ` (${filters.selectedCategories.length})` : ''}`,
            <View style={styles.chipContainer}>
              {CATEGORIES.map((category) => (
                <TouchableOpacity
                  key={category}
                  style={[
                    styles.chip,
                    filters.selectedCategories.includes(category) && styles.chipActive
                  ]}
                  onPress={() => toggleCategory(category)}
                >
                  <AppText
                    variant="small"
                    style={[
                      styles.chipText,
                      filters.selectedCategories.includes(category) && styles.chipTextActive
                    ]}
                  >
                    {category}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>,
            'categories'
          )}

          {/* Availability */}
          {renderSection(
            'Availability',
            <View style={styles.availabilityOptions}>
              {[
                { value: 'all', label: 'All Items' },
                { value: 'in_stock', label: 'In Stock Only' },
                { value: 'on_sale', label: 'On Sale' },
              ].map((option) => (
                <TouchableOpacity
                  key={option.value}
                  style={[
                    styles.availabilityOption,
                    filters.availability === option.value && styles.availabilityOptionActive
                  ]}
                  onPress={() => updateFilters({ availability: option.value as any })}
                >
                  <AppText
                    variant="body"
                    style={[
                      styles.availabilityText,
                      filters.availability === option.value && styles.availabilityTextActive
                    ]}
                  >
                    {option.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>,
            'availability'
          )}

          {/* Minimum Rating */}
          {renderSection(
            `Minimum Rating: ${filters.rating > 0 ? `${filters.rating} stars` : 'Any'}`,
            <View style={styles.ratingContainer}>
              {[0, 1, 2, 3, 4, 5].map((rating) => (
                <TouchableOpacity
                  key={rating}
                  style={[
                    styles.ratingOption,
                    filters.rating === rating && styles.ratingOptionActive
                  ]}
                  onPress={() => updateFilters({ rating })}
                >
                  <View style={styles.starsContainer}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        size={14}
                        color={star <= rating ? '#FFD700' : colors.text.secondary}
                        fill={star <= rating ? '#FFD700' : 'none'}
                      />
                    ))}
                  </View>
                  <AppText variant="small" style={styles.ratingText}>
                    {rating === 0 ? 'Any' : `${rating}+ stars`}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>,
            'rating'
          )}
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          {resultCount !== undefined && (
            <AppText variant="small" color="secondary" style={styles.resultCount}>
              {resultCount} items found
            </AppText>
          )}
          <View style={styles.footerButtons}>
            <Button
              title="Reset"
              variant="secondary"
              size="md"
              onPress={resetFilters}
              style={styles.resetButton}
            />
            <Button
              title="Apply Filters"
              variant="primary"
              size="md"
              onPress={applyFilters}
              style={styles.applyButton}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    marginRight: 8,
  },
  filterBadge: {
    backgroundColor: '#7928CA',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    color: colors.background.main,
    fontWeight: 'bold',
  },
  closeButton: {
    padding: 4,
  },
  scrollView: {
    flex: 1,
  },
  section: {
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.background.main,
  },
  sectionTitle: {
    flex: 1,
  },
  chevron: {
    transform: [{ rotate: '0deg' }],
  },
  chevronExpanded: {
    transform: [{ rotate: '180deg' }],
  },
  sectionContent: {
    padding: 16,
    backgroundColor: colors.background.off,
  },
  sortOptions: {
    gap: 12,
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  sortOptionActive: {
    borderColor: '#7928CA',
    backgroundColor: 'rgba(121, 40, 202, 0.05)',
  },
  sortOptionText: {
    marginLeft: 8,
    flex: 1,
  },
  sortOptionTextActive: {
    color: '#7928CA',
    fontWeight: '500',
  },
  priceRange: {
    gap: 16,
  },
  priceInputContainer: {
    gap: 16,
  },
  priceInput: {
    gap: 8,
  },
  priceButtonContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  priceButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.background.off,
    minWidth: 50,
  },
  priceButtonActive: {
    backgroundColor: '#7928CA',
    borderColor: '#7928CA',
  },
  priceButtonText: {
    textAlign: 'center',
    fontSize: 10,
  },
  priceButtonTextActive: {
    color: colors.background.main,
    fontWeight: '500',
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  chipActive: {
    backgroundColor: '#7928CA',
    borderColor: '#7928CA',
  },
  chipText: {
    textAlign: 'center',
  },
  chipTextActive: {
    color: colors.background.main,
    fontWeight: '500',
  },
  availabilityOptions: {
    gap: 8,
  },
  availabilityOption: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  availabilityOptionActive: {
    borderColor: '#7928CA',
    backgroundColor: 'rgba(121, 40, 202, 0.05)',
  },
  availabilityText: {
    textAlign: 'center',
  },
  availabilityTextActive: {
    color: '#7928CA',
    fontWeight: '500',
  },
  ratingContainer: {
    gap: 8,
  },
  ratingOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  ratingOptionActive: {
    borderColor: '#7928CA',
    backgroundColor: 'rgba(121, 40, 202, 0.05)',
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 2,
    marginRight: 8,
  },
  ratingText: {
    flex: 1,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    backgroundColor: colors.background.main,
  },
  resultCount: {
    textAlign: 'center',
    marginBottom: 12,
  },
  footerButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  resetButton: {
    flex: 1,
  },
  applyButton: {
    flex: 2,
  },
});

export { SearchFilters };