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
  SafeAreaView
} from 'react-native';
import { X, ArrowRightLeft, Search, Plus, Calendar, Check, Eye, ShoppingBag, Shirt } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { PlannedOutfit, OutfitItem } from '../../planner/types';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { getDayNameForDate } from '../weeklyPlanParser';
import { googleSearchService, SearchResult } from '../../../services/search/GoogleSearchService';
import { braveSearchService } from '../../../services/search/BraveSearchService';
import { searchItemToWardrobeService } from '../../../services/searchItemToWardrobeService';
import { inferCategory, wardrobeItemCategory } from '../categoryInference';
import { AppSpinner } from '../../../components/ui/FashionLoader';

// Maps validateOutfit's missingSlots words ('top' | 'bottoms' | 'shoes') to
// WardrobeCategory values used by wardrobeItemCategory/getFilteredWardrobe.
const SLOT_TO_CATEGORY: Record<string, string> = {
  top: 'tops',
  bottoms: 'bottoms',
  shoes: 'footwear',
};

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
  title?: string;
  showItemActions?: boolean;
  onViewItem?: (item: OutfitItem) => void;
  onShopSimilar?: (item: OutfitItem) => void;
  onShopItem?: (item: OutfitItem) => void;
  onTryOnItem?: (item: OutfitItem) => void;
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
  isSaved,
  title,
  showItemActions = false,
  onViewItem,
  onShopSimilar,
  onShopItem,
  onTryOnItem
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [searchResults, setSearchResults] = useState<Record<number, SearchResult[]>>({});
  const [searchingIndex, setSearchingIndex] = useState<number | null>(null);
  const [expandedAddSlot, setExpandedAddSlot] = useState<string | null>(null);
  const [addSearchResults, setAddSearchResults] = useState<Record<string, SearchResult[]>>({});
  const [searchingSlot, setSearchingSlot] = useState<string | null>(null);
  const dayName = getDayNameForDate(dateKey);
  const headerTitle = title || dayName;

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
      url: result.url,
      source: 'suggestion'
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

  // Search the web for an item to fill a missing outfit slot. Keyed by slot
  // name (not index) so two missing slots never share search state.
  const handleSearchForSlot = useCallback(async (slot: string) => {
    setSearchingSlot(slot);
    try {
      let results = await googleSearchService.searchFashionItems(slot, { limit: 10 });
      if (!results.length) {
        console.log('⚠️ SerpAPI returned no results, falling back to Brave Search');
        results = await braveSearchService.searchFashionItems(slot, { limit: 10 });
      }
      setAddSearchResults(prev => ({ ...prev, [slot]: results }));
    } catch (err) {
      console.error('Slot search failed:', err);
      setAddSearchResults(prev => ({ ...prev, [slot]: [] }));
    } finally {
      setSearchingSlot(null);
    }
  }, []);

  // Select a web search result to fill a missing slot — appends as a new
  // outfit item (current outfit.items.length, read at click time) and saves
  // to wardrobe in the background, mirroring handleSelectSearchResult.
  const handleSelectAddSlotResult = async (result: SearchResult) => {
    const addIndex = outfit.items.length;
    onSwapItem(addIndex, {
      id: `search-${result.id}-${Date.now()}`,
      name: result.title,
      image: result.image || undefined,
      brand: result.brand,
      price: result.price ? parseFloat(result.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
      url: result.url,
      source: 'suggestion'
    });
    setExpandedAddSlot(null);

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

  // Filter wardrobe items by category when swapping. Uses the same category
  // logic as outfit matching (stored category, else name inference) and never
  // falls back to the full wardrobe — wrong-category swaps are worse than an
  // empty list with a clear message.
  const getFilteredWardrobe = useMemo(() => {
    return (categoryType?: string) => {
      if (!categoryType) return wardrobeItems;
      return wardrobeItems.filter(wi => wardrobeItemCategory(wi) === categoryType);
    };
  }, [wardrobeItems]);

  const handleSelectReplacement = (itemIndex: number, wardrobeItem: SavedWardrobeItem) => {
    onSwapItem(itemIndex, {
      id: `wardrobe-${wardrobeItem.id}-${Date.now()}`,
      name: wardrobeItem.name,
      image: wardrobeItem.flat_lay_url || wardrobeItem.image_url || undefined,
      brand: wardrobeItem.brand,
      price: wardrobeItem.price,
      wardrobeItemId: wardrobeItem.id,
      source: 'wardrobe'
    });
    setExpandedIndex(null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{headerTitle}</Text>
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
            const candidates = getFilteredWardrobe(category);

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

                  {!showItemActions ? (
                    isSuggestion ? (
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
                    )
                  ) : null}
                </View>

                {showItemActions ? (
                  <View style={styles.itemActions}>
                    {onViewItem ? (
                      <TouchableOpacity style={styles.itemActionChip} onPress={() => onViewItem(item)}>
                        <Eye size={13} color={colors.text.primary} />
                        <Text style={styles.itemActionChipText}>View</Text>
                      </TouchableOpacity>
                    ) : null}
                    {onShopSimilar ? (
                      <TouchableOpacity style={styles.itemActionChip} onPress={() => onShopSimilar(item)}>
                        <Search size={13} color={colors.text.primary} />
                        <Text style={styles.itemActionChipText}>Shop Similar</Text>
                      </TouchableOpacity>
                    ) : null}
                    {onShopItem ? (
                      <TouchableOpacity style={styles.itemActionChip} onPress={() => onShopItem(item)}>
                        <ShoppingBag size={13} color={colors.text.primary} />
                        <Text style={styles.itemActionChipText}>Shop</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={styles.itemActionChip}
                      onPress={() => isSuggestion ? handleFindItem(index, item.name) : setExpandedIndex(isExpanded ? null : index)}
                    >
                      <ArrowRightLeft size={13} color={colors.text.primary} />
                      <Text style={styles.itemActionChipText}>Swap</Text>
                    </TouchableOpacity>
                    {onTryOnItem ? (
                      <TouchableOpacity style={[styles.itemActionChip, styles.tryOnActionChip]} onPress={() => onTryOnItem(item)}>
                        <Shirt size={13} color="#fff" />
                        <Text style={[styles.itemActionChipText, styles.tryOnActionChipText]}>Try On</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {isExpanded && isSuggestion && (
                  <View style={styles.wardrobePicker}>
                    {candidates.length ? (
                      <>
                        <Text style={styles.pickerLabel}>From your wardrobe</Text>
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
                      </>
                    ) : null}
                    <Text style={styles.pickerLabel}>
                      Search results for "{item.name}"
                    </Text>
                    {searchingIndex === index ? (
                      <View style={styles.searchLoading}>
                        <AppSpinner size={16} color={colors.primary} />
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
                    {candidates.length ? (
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
                    ) : (
                      <Text style={styles.noResults}>
                        No {category ?? 'matching'} items in your wardrobe yet
                      </Text>
                    )}
                  </View>
                )}
              </View>
            );
          })}

          {outfit.missingSlots?.length ? (
            <View style={styles.addSection}>
              <Text style={styles.sectionTitle}>Complete the look</Text>
              {outfit.missingSlots.map((slot) => {
                const slotCategory = SLOT_TO_CATEGORY[slot];
                const expanded = expandedAddSlot === slot;
                const candidates = getFilteredWardrobe(slotCategory);
                const isSearching = searchingSlot === slot;
                const slotSearchResults = addSearchResults[slot];

                return (
                  <View key={slot} style={styles.addRow}>
                    <TouchableOpacity
                      style={styles.addButton}
                      onPress={() => {
                        const next = expanded ? null : slot;
                        setExpandedAddSlot(next);
                        if (next) {
                          setExpandedIndex(null);
                        }
                      }}
                    >
                      <Plus size={15} color={colors.primary} />
                      <Text style={styles.addButtonText}>Add {slot}</Text>
                    </TouchableOpacity>
                    {expanded ? (
                      <View style={styles.wardrobePicker}>
                        {candidates.length ? (
                          <>
                            <Text style={styles.pickerLabel}>From your wardrobe</Text>
                            <FlatList
                              data={candidates}
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              keyExtractor={(wi) => wi.id}
                              contentContainerStyle={styles.pickerList}
                              renderItem={({ item: wi }) => (
                                <TouchableOpacity
                                  style={styles.pickerItem}
                                  onPress={() => {
                                    const addIndex = outfit.items.length;
                                    onSwapItem(addIndex, {
                                      id: `wardrobe-${wi.id}-${Date.now()}`,
                                      name: wi.name,
                                      image: wi.flat_lay_url || wi.image_url || undefined,
                                      brand: wi.brand,
                                      price: wi.price,
                                      wardrobeItemId: wi.id,
                                      source: 'wardrobe',
                                    });
                                    setExpandedAddSlot(null);
                                  }}
                                >
                                  <Image
                                    source={{ uri: wi.flat_lay_url || wi.image_url }}
                                    style={styles.pickerImage}
                                  />
                                  <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                                </TouchableOpacity>
                              )}
                            />
                          </>
                        ) : (
                          <TouchableOpacity
                            style={styles.findFallback}
                            onPress={() => handleSearchForSlot(slot)}
                          >
                            <Search size={14} color={colors.primary} />
                            <Text style={styles.findFallbackText}>
                              No {slot} in your wardrobe — search the web
                            </Text>
                          </TouchableOpacity>
                        )}

                        {isSearching || slotSearchResults ? (
                          <Text style={styles.pickerLabel}>Search results for "{slot}"</Text>
                        ) : null}
                        {isSearching ? (
                          <View style={styles.searchLoading}>
                            <AppSpinner size={16} color={colors.primary} />
                            <Text style={styles.searchLoadingText}>Searching...</Text>
                          </View>
                        ) : slotSearchResults?.length ? (
                          <FlatList
                            data={slotSearchResults}
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            keyExtractor={(sr) => sr.id}
                            contentContainerStyle={styles.pickerList}
                            renderItem={({ item: sr }) => (
                              <TouchableOpacity
                                style={styles.pickerItem}
                                onPress={() => handleSelectAddSlotResult(sr)}
                              >
                                {sr.image ? (
                                  <Image source={{ uri: sr.image }} style={styles.pickerImage} />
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
                        ) : slotSearchResults ? (
                          <Text style={styles.noResults}>No results found</Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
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
  itemActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#f0f0f0'
  },
  itemActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)'
  },
  itemActionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.primary
  },
  tryOnActionChip: {
    backgroundColor: colors.primary
  },
  tryOnActionChipText: {
    color: '#fff'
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
  addSection: {
    gap: 12
  },
  addRow: {
    paddingHorizontal: 20
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    alignSelf: 'flex-start'
  },
  addButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary
  },
  findFallback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8
  },
  findFallbackText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600'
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
