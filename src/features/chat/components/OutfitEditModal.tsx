import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Image,
  FlatList,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { X, ArrowRightLeft, Search, Plus, Calendar, Check } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { PlannedOutfit, OutfitItem } from '../../planner/types';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { getDayNameForDate } from '../weeklyPlanParser';
import { googleSearchService, SearchResult } from '../../../services/search/GoogleSearchService';
import { braveSearchService } from '../../../services/search/BraveSearchService';
import { searchItemToWardrobeService } from '../../../services/searchItemToWardrobeService';

interface OutfitEditModalProps {
  visible: boolean;
  dateKey: string;
  outfit: PlannedOutfit;
  wardrobeItems: SavedWardrobeItem[];
  onClose: () => void;
  onSwapItem: (itemIndex: number, newItem: OutfitItem) => void;
  onSave: () => void;
  onSearchForItem: (itemName: string) => void;
  isSaved: boolean;
}

const OutfitEditModal: React.FC<OutfitEditModalProps> = ({
  visible,
  dateKey,
  outfit,
  wardrobeItems,
  onClose,
  onSwapItem,
  onSave,
  onSearchForItem,
  isSaved
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [searchResults, setSearchResults] = useState<Record<number, SearchResult[]>>({});
  const [searchingIndex, setSearchingIndex] = useState<number | null>(null);
  const dayName = getDayNameForDate(dateKey);

  // Search for replacement items when "Find" is tapped on a suggestion
  const handleFindItem = useCallback(async (index: number, itemName: string) => {
    // Toggle off if already expanded
    if (expandedIndex === index) {
      setExpandedIndex(null);
      return;
    }
    setExpandedIndex(index);

    // Skip fetch if results are already cached for this index
    if (searchResults[index]?.length) return;

    setSearchingIndex(index);
    try {
      // Try SerpAPI first (Google Shopping + Amazon), fall back to Brave Image Search
      let results = await googleSearchService.searchFashionItems(itemName, { limit: 10 });
      if (!results.length) {
        console.log('⚠️ SerpAPI returned no results, falling back to Brave Search');
        results = await braveSearchService.searchFashionItems(itemName, { limit: 10 });
      }
      setSearchResults(prev => ({ ...prev, [index]: results }));
    } catch (err) {
      console.error('Find item search failed:', err);
      setSearchResults(prev => ({ ...prev, [index]: [] }));
    } finally {
      setSearchingIndex(null);
    }
  }, [expandedIndex, searchResults]);

  // Select a search result as replacement — also saves to wardrobe
  const handleSelectSearchResult = async (itemIndex: number, result: SearchResult) => {
    onSwapItem(itemIndex, {
      id: `search-${result.id}-${Date.now()}`,
      name: result.title,
      image: result.image || undefined,
      brand: result.brand,
      price: result.price ? parseFloat(result.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
      source: 'wardrobe'
    });
    setExpandedIndex(null);

    // Save to wardrobe in the background
    try {
      await searchItemToWardrobeService.saveToWardrobe({
        id: result.id,
        title: result.title,
        brand: result.brand,
        price: result.price,
        image: result.image,
        url: result.url,
        source: 'web',
      });
      console.log('✅ Search item saved to wardrobe:', result.title);
    } catch (err) {
      console.warn('⚠️ Failed to save search item to wardrobe:', err);
    }
  };

  // Filter wardrobe items by category when swapping
  const getFilteredWardrobe = useMemo(() => {
    return (categoryType?: string) => {
      if (!categoryType) return wardrobeItems;
      return wardrobeItems.filter(wi => wi.category_type === categoryType);
    };
  }, [wardrobeItems]);

  // Infer category from outfit item name for filtering
  const inferCategory = (name: string): string | undefined => {
    const lower = name.toLowerCase();
    if (/\b(shirt|top|blouse|tee|t-shirt|sweater|hoodie|polo|tank)\b/.test(lower)) return 'tops';
    if (/\b(pants|jeans|trousers|shorts|skirt|legging)\b/.test(lower)) return 'bottoms';
    if (/\b(jacket|coat|blazer|cardigan|vest|parka)\b/.test(lower)) return 'outerwear';
    if (/\b(dress|jumpsuit|romper)\b/.test(lower)) return 'dresses';
    if (/\b(shoes|sneakers|boots|sandals|loafers|heels|flats)\b/.test(lower)) return 'footwear';
    if (/\b(bag|hat|belt|scarf|watch|sunglasses|jewelry|necklace|bracelet|earring)\b/.test(lower)) return 'accessories';
    return undefined;
  };

  const handleSelectReplacement = (itemIndex: number, wardrobeItem: SavedWardrobeItem) => {
    onSwapItem(itemIndex, {
      id: `wardrobe-${wardrobeItem.id}-${Date.now()}`,
      name: wardrobeItem.name,
      image: wardrobeItem.flat_lay_url || wardrobeItem.image_url || undefined,
      brand: wardrobeItem.brand,
      price: wardrobeItem.price,
      source: 'wardrobe'
    });
    setExpandedIndex(null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{dayName}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <X size={22} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
          <OutfitCollage
            outfit={outfit}
            dateLabel={dateKey}
            whiteBackground
            editMode
            onSuggestionPress={(item) => {
              const idx = outfit.items.findIndex(i => i.id === item.id);
              if (idx >= 0) handleFindItem(idx, item.name);
            }}
            onSave={onSave}
            isSaved={isSaved}
          />

          <Text style={styles.sectionTitle}>Items</Text>

          {outfit.items.map((item, index) => {
            const isSuggestion = item.source === 'suggestion';
            const isExpanded = expandedIndex === index;
            const category = inferCategory(item.name);
            const filtered = getFilteredWardrobe(category);
            // Fall back to full list if filtered is too small
            const candidates = filtered.length >= 2 ? filtered : wardrobeItems;

            return (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemInfo}>
                  {item.image ? (
                    <Image source={{ uri: item.image }} style={styles.itemThumb} />
                  ) : (
                    <View style={[styles.itemThumb, styles.itemThumbPlaceholder]}>
                      {isSuggestion ? (
                        <Plus size={16} color={colors.text.secondary} />
                      ) : (
                        <Text style={styles.itemThumbLetter}>{item.name.charAt(0)}</Text>
                      )}
                    </View>
                  )}
                  <View style={styles.itemText}>
                    <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
                    {item.brand ? (
                      <Text style={styles.itemBrand} numberOfLines={1}>{item.brand}</Text>
                    ) : null}
                    <Text style={styles.itemSource}>
                      {isSuggestion ? 'Suggestion' : 'From wardrobe'}
                    </Text>
                  </View>

                  {isSuggestion ? (
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => handleFindItem(index, item.name)}
                    >
                      <Search size={14} color="#fff" />
                      <Text style={styles.actionButtonText}>Find</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.actionButton, styles.swapButton]}
                      onPress={() => setExpandedIndex(isExpanded ? null : index)}
                    >
                      <ArrowRightLeft size={14} color={colors.primary} />
                      <Text style={[styles.actionButtonText, styles.swapButtonText]}>Swap</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {isExpanded && isSuggestion && (
                  <View style={styles.wardrobePicker}>
                    <Text style={styles.pickerLabel}>
                      Search results for "{item.name}"
                    </Text>
                    {searchingIndex === index ? (
                      <View style={styles.searchLoading}>
                        <ActivityIndicator size="small" color={colors.primary} />
                        <Text style={styles.searchLoadingText}>Searching...</Text>
                      </View>
                    ) : searchResults[index]?.length ? (
                      <FlatList
                        data={searchResults[index]}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyExtractor={sr => sr.id}
                        contentContainerStyle={styles.pickerList}
                        renderItem={({ item: sr }) => (
                          <TouchableOpacity
                            style={styles.pickerItem}
                            onPress={() => handleSelectSearchResult(index, sr)}
                          >
                            {sr.image ? (
                              <Image
                                source={{ uri: sr.image }}
                                style={styles.pickerImage}
                              />
                            ) : (
                              <View style={[styles.pickerImage, styles.pickerImagePlaceholder]}>
                                <Search size={16} color={colors.text.secondary} />
                              </View>
                            )}
                            <Text style={styles.pickerName} numberOfLines={1}>{sr.title}</Text>
                            {sr.price ? (
                              <Text style={styles.pickerPrice}>{sr.price}</Text>
                            ) : null}
                          </TouchableOpacity>
                        )}
                      />
                    ) : (
                      <Text style={styles.noResults}>No results found</Text>
                    )}
                  </View>
                )}

                {isExpanded && !isSuggestion && (
                  <View style={styles.wardrobePicker}>
                    <Text style={styles.pickerLabel}>
                      Choose replacement{category ? ` (${category})` : ''}
                    </Text>
                    <FlatList
                      data={candidates}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      keyExtractor={wi => wi.id}
                      contentContainerStyle={styles.pickerList}
                      renderItem={({ item: wi }) => (
                        <TouchableOpacity
                          style={styles.pickerItem}
                          onPress={() => handleSelectReplacement(index, wi)}
                        >
                          <Image
                            source={{ uri: wi.flat_lay_url || wi.image_url }}
                            style={styles.pickerImage}
                          />
                          <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                        </TouchableOpacity>
                      )}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.saveButton, isSaved && styles.saveButtonSaved]}
            onPress={onSave}
            disabled={isSaved}
          >
            {isSaved ? (
              <Check size={18} color="#4CAF50" />
            ) : (
              <Calendar size={18} color="#fff" />
            )}
            <Text style={[styles.saveButtonText, isSaved && styles.saveButtonTextSaved]}>
              {isSaved ? 'Saved to planner' : 'Save to planner'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

export default OutfitEditModal;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#eee'
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary
  },
  closeButton: {
    position: 'absolute',
    right: 20
  },
  body: {
    flex: 1
  },
  bodyContent: {
    paddingVertical: 20,
    gap: 20
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
    paddingHorizontal: 20
  },
  itemRow: {
    paddingHorizontal: 20
  },
  itemInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#f0f0f0'
  },
  itemThumb: {
    width: 44,
    height: 44,
    borderRadius: 10
  },
  itemThumbPlaceholder: {
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  itemThumbLetter: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.secondary
  },
  itemText: {
    flex: 1
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary
  },
  itemBrand: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 1
  },
  itemSource: {
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 2,
    opacity: 0.7
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.primary
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff'
  },
  swapButton: {
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1,
    borderColor: colors.primary
  },
  swapButtonText: {
    color: colors.primary
  },
  wardrobePicker: {
    paddingVertical: 12,
    gap: 8
  },
  pickerLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary
  },
  pickerList: {
    gap: 10
  },
  pickerItem: {
    width: 72,
    alignItems: 'center',
    gap: 4
  },
  pickerImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: '#f5f5f5'
  },
  pickerName: {
    fontSize: 10,
    color: colors.text.secondary,
    textAlign: 'center'
  },
  pickerPrice: {
    fontSize: 9,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center'
  },
  pickerImagePlaceholder: {
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  searchLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16
  },
  searchLoadingText: {
    fontSize: 12,
    color: colors.text.secondary
  },
  noResults: {
    fontSize: 12,
    color: colors.text.secondary,
    paddingVertical: 12,
    fontStyle: 'italic'
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#eee'
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: colors.primary
  },
  saveButtonSaved: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderWidth: 1,
    borderColor: '#4CAF50'
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff'
  },
  saveButtonTextSaved: {
    color: '#4CAF50'
  }
});
