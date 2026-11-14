import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Alert,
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
import { GestureHandlerRootView, Swipeable } from 'react-native-gesture-handler';
import { X, ArrowRightLeft, Search, Plus, Calendar, Check, Eye, ShoppingBag, Shirt, Trash2 } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { PlannedOutfit, OutfitItem } from '../../planner/types';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { getDayNameForDate } from '../weeklyPlanParser';
import type { SearchResult } from '../../../services/search/GoogleSearchService';
import { searchItemToWardrobeService } from '../../../services/searchItemToWardrobeService';
import { outfitMatchingService } from '../../../services/outfitMatchingService';
import { inferCategory, wardrobeItemCategory } from '../categoryInference';
import { hydrateOutfitItemCategories } from '../enrichPlanItems';
import { validateOutfit } from '../outfitValidator';
import { AppSpinner } from '../../../components/ui/FashionLoader';
import { rankWardrobeSwapCandidates, type RankedSwap } from '../../stylist/engine/swapRanking';
import type { DayRequirement } from '../../stylist/types';

// Maps validateOutfit's missingSlots words ('top' | 'bottoms' | 'shoes') to
// WardrobeCategory values used by wardrobeItemCategory/getFilteredWardrobe.
const SLOT_TO_CATEGORY: Record<string, string> = {
  set: 'outfit_set',
  dress: 'dresses',
  top: 'tops',
  bottoms: 'bottoms',
  shoes: 'footwear',
  outerwear: 'outerwear',
};

const CATEGORY_DISPLAY: Record<string, string> = {
  accessories: 'accessories',
  bottoms: 'bottoms',
  dresses: 'dresses',
  footwear: 'shoes',
  outfit_set: 'matching sets',
  outerwear: 'outerwear',
  tops: 'tops',
};

interface OutfitEditModalProps {
  visible: boolean;
  dateKey: string;
  outfit: PlannedOutfit;
  wardrobeItems: SavedWardrobeItem[];
  onClose: () => void;
  onSwapItem: (itemIndex: number, newItem: OutfitItem) => void;
  onRemoveItem?: (itemIndex: number) => void;
  onSave: () => void;
  onSearchForItem: (itemName: string) => void;
  isSaved: boolean;
  title?: string;
  showItemActions?: boolean;
  onViewItem?: (item: OutfitItem) => void;
  onShopSimilar?: (item: OutfitItem) => void;
  onShopItem?: (item: OutfitItem) => void;
  onTryOnItem?: (item: OutfitItem) => void;
  searchGenderToken?: 'men' | 'women' | null;
  /** The day's requirement, for ranking swaps; the regular day band when absent. */
  dayRequirement?: DayRequirement | null;
}

const OutfitEditModal: React.FC<OutfitEditModalProps> = ({
  visible,
  dateKey,
  outfit,
  wardrobeItems,
  onClose,
  onSwapItem,
  onRemoveItem,
  onSave,
  onSearchForItem,
  isSaved,
  title,
  showItemActions = false,
  onViewItem,
  onShopSimilar,
  onShopItem,
  onTryOnItem,
  searchGenderToken,
  dayRequirement,
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [searchResults, setSearchResults] = useState<Record<number, SearchResult[]>>({});
  const [searchingIndex, setSearchingIndex] = useState<number | null>(null);
  const [expandedAddSlot, setExpandedAddSlot] = useState<string | null>(null);
  const [addSearchResults, setAddSearchResults] = useState<Record<string, SearchResult[]>>({});
  const [searchingSlot, setSearchingSlot] = useState<string | null>(null);
  const [wardrobeMatchResults, setWardrobeMatchResults] = useState<Record<string, SavedWardrobeItem[]>>({});
  const [selectedWebResults, setSelectedWebResults] = useState<Record<number, SearchResult>>({});
  const [matchQuality, setMatchQuality] = useState<Record<string, 'visual' | 'metadata'>>({});
  const dayName = getDayNameForDate(dateKey);
  const headerTitle = title || dayName;
  const categoryAwareItems = useMemo(
    () => hydrateOutfitItemCategories(outfit.items, wardrobeItems),
    [outfit.items, wardrobeItems],
  );
  const liveValidation = useMemo(
    () => validateOutfit(categoryAwareItems),
    [categoryAwareItems],
  );
  const requiredMissingSlots = useMemo(
    () => liveValidation.missingSlots.filter(slot => slot !== 'outerwear'),
    [liveValidation.missingSlots],
  );
  const displayOutfit = useMemo(() => ({
    ...outfit,
    items: categoryAwareItems,
    missingSlots: requiredMissingSlots.length ? requiredMissingSlots : undefined,
    clashWarning: liveValidation.clashWarning || undefined,
    duplicateSlots: liveValidation.duplicateSlots.length
      ? liveValidation.duplicateSlots
      : undefined,
  }), [categoryAwareItems, liveValidation, outfit, requiredMissingSlots]);
  const completionSlots = useMemo(() => {
    return requiredMissingSlots.includes('top') && requiredMissingSlots.includes('bottoms')
      ? ['set', 'dress', ...requiredMissingSlots]
      : requiredMissingSlots;
  }, [requiredMissingSlots]);
  const showOptionalOuterwear = useMemo(() => {
    const categories = categoryAwareItems.map(item => item.category || inferCategory(item.name));
    const hasOuterwear = categories.includes('outerwear');
    const hasLayerableBase = categories.some(category =>
      category === 'dresses'
      || category === 'outfit_set'
      || category === 'tops',
    );
    return hasLayerableBase && !hasOuterwear;
  }, [categoryAwareItems]);

  useEffect(() => {
    setExpandedIndex(null);
    setSearchResults({});
    setSearchingIndex(null);
    setExpandedAddSlot(null);
    setAddSearchResults({});
    setSearchingSlot(null);
    setWardrobeMatchResults({});
    setSelectedWebResults({});
    setMatchQuality({});
  }, [dateKey, visible]);

  const offerSaveToWardrobe = useCallback((result: SearchResult) => {
    Alert.alert(
      'Save this item to your wardrobe?',
      'It is already added to this outfit. Saving it will also run wardrobe image categorization.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Save to wardrobe',
          onPress: () => {
            void searchItemToWardrobeService.saveToWardrobe({
              id: result.id,
              title: result.title,
              brand: result.brand,
              price: result.price,
              image: result.image,
              url: result.url,
              source: 'web',
            }).then(saved => {
              if (!saved.success) Alert.alert('Could not save item', saved.message);
            });
          },
        },
      ],
    );
  }, []);

  const searchForItemIndex = useCallback(async (index: number, refresh = false) => {
    const item = categoryAwareItems[index];
    const expectedCategory = item?.category || inferCategory(item?.name || '');
    if (!expectedCategory) return;
    setSearchingIndex(index);
    try {
      const prior = searchResults[index] || [];
      const response = await outfitMatchingService.findWebMatches({
        outfit,
        targetCategory: expectedCategory,
        targetIndex: index,
        genderToken: searchGenderToken,
        wardrobeItems,
        excludedProductKeys: refresh ? prior.map(result => result.productId || result.url || result.id) : [],
        refresh,
      });
      setSearchResults(previous => ({ ...previous, [index]: response.results }));
      setMatchQuality(previous => ({ ...previous, [`item:${index}`]: response.quality }));
    } catch (err) {
      console.error('Find item search failed:', err);
      setSearchResults(previous => ({ ...previous, [index]: [] }));
    } finally {
      setSearchingIndex(null);
    }
  }, [categoryAwareItems, outfit, searchGenderToken, searchResults, wardrobeItems]);

  const handleFindItem = useCallback(async (index: number, _itemName?: string) => {
    const item = categoryAwareItems[index];
    const expectedCategory = item?.category || inferCategory(item?.name || '');
    if (!expectedCategory) return;
    setExpandedIndex(index);
    setExpandedAddSlot(null);
    // Opening Swap is not consent to run a web search. Start with owned
    // wardrobe choices and make the separate Search web control deliberate.
    setSearchResults(previous => {
      const next = { ...previous };
      delete next[index];
      return next;
    });
    setSelectedWebResults(previous => {
      const next = { ...previous };
      delete next[index];
      return next;
    });

    void outfitMatchingService.rankWardrobeMatches({
      outfit,
      targetCategory: expectedCategory,
      targetIndex: index,
      genderToken: searchGenderToken,
    }, wardrobeItems).then(results => {
      setWardrobeMatchResults(previous => ({ ...previous, [`item:${index}`]: results }));
    });
  }, [categoryAwareItems, outfit, searchGenderToken, wardrobeItems]);

  const handleSelectSearchResult = (itemIndex: number, result: SearchResult) => {
    const category = categoryAwareItems[itemIndex]?.category
      || inferCategory(categoryAwareItems[itemIndex]?.name || result.title);
    onSwapItem(itemIndex, {
      id: `search-${result.id}-${Date.now()}`,
      name: result.title,
      image: result.image || undefined,
      brand: result.brand,
      price: result.price ? parseFloat(result.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
      url: result.url,
      source: 'suggestion',
      category,
      acceptedSuggestion: true,
      ownershipSource: 'accepted_suggestion',
    });
    setSelectedWebResults(previous => ({ ...previous, [itemIndex]: result }));
    setExpandedIndex(itemIndex);
  };

  // Search the web for an item to fill a missing outfit slot. Keyed by slot
  // name (not index) so two missing slots never share search state.
  const handleSearchForSlot = useCallback(async (slot: string, refresh = false) => {
    setSearchingSlot(slot);
    try {
      const expectedCategory = SLOT_TO_CATEGORY[slot] as OutfitItem['category'];
      const prior = addSearchResults[slot] || [];
      const response = await outfitMatchingService.findWebMatches({
        outfit,
        targetCategory: expectedCategory,
        genderToken: searchGenderToken,
        wardrobeItems,
        excludedProductKeys: refresh ? prior.map(result => result.productId || result.url || result.id) : [],
        refresh,
      });
      setAddSearchResults(previous => ({ ...previous, [slot]: response.results }));
      setMatchQuality(previous => ({ ...previous, [`slot:${slot}`]: response.quality }));
    } catch (err) {
      console.error('Slot search failed:', err);
      setAddSearchResults(previous => ({ ...previous, [slot]: [] }));
    } finally {
      setSearchingSlot(null);
    }
  }, [addSearchResults, outfit, searchGenderToken, wardrobeItems]);

  const handleOpenSlot = useCallback((slot: string) => {
    const expectedCategory = SLOT_TO_CATEGORY[slot] as OutfitItem['category'];
    setExpandedAddSlot(slot);
    setExpandedIndex(null);
    setAddSearchResults(previous => {
      const next = { ...previous };
      delete next[slot];
      return next;
    });
    void outfitMatchingService.rankWardrobeMatches({
      outfit,
      targetCategory: expectedCategory,
      genderToken: searchGenderToken,
    }, wardrobeItems).then(results => {
      setWardrobeMatchResults(previous => ({ ...previous, [`slot:${slot}`]: results }));
    });
  }, [outfit, searchGenderToken, wardrobeItems]);

  // Select a web search result to fill a missing slot — appends as a new
  // outfit item (current outfit.items.length, read at click time) and saves
  // to wardrobe in the background, mirroring handleSelectSearchResult.
  const handleSelectAddSlotResult = (slot: string, result: SearchResult) => {
    const addIndex = outfit.items.length;
    onSwapItem(addIndex, {
      id: `search-${result.id}-${Date.now()}`,
      name: result.title,
      image: result.image || undefined,
      brand: result.brand,
      price: result.price ? parseFloat(result.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
      url: result.url,
      source: 'suggestion',
      category: SLOT_TO_CATEGORY[slot] as OutfitItem['category'],
      acceptedSuggestion: true,
      ownershipSource: 'accepted_suggestion',
    });
    setSearchResults(previous => ({
      ...previous,
      [addIndex]: addSearchResults[slot] || [],
    }));
    setSelectedWebResults(previous => ({ ...previous, [addIndex]: result }));
    setMatchQuality(previous => ({
      ...previous,
      [`item:${addIndex}`]: matchQuality[`slot:${slot}`] || 'metadata',
    }));
    setExpandedAddSlot(null);
    setExpandedIndex(addIndex);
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

  // Best matches first: each candidate is scored as the outfit with it swapped
  // in. Rule-breaking pieces go last with a "less ideal" label, never hidden.
  const rankCandidates = useCallback(
    (slotIndex: number, candidates: SavedWardrobeItem[]): RankedSwap<SavedWardrobeItem>[] =>
      rankWardrobeSwapCandidates({
        outfitItems: categoryAwareItems,
        slotIndex,
        candidates,
        wardrobeItems,
        req: dayRequirement,
      }),
    [categoryAwareItems, dayRequirement, wardrobeItems],
  );

  const renderLessIdeal = (lessIdeal: boolean) =>
    lessIdeal ? <Text style={styles.pickerLessIdeal}>Less ideal</Text> : null;

  const handleSelectReplacement = (itemIndex: number, wardrobeItem: SavedWardrobeItem) => {
    onSwapItem(itemIndex, {
      id: `wardrobe-${wardrobeItem.id}-${Date.now()}`,
      name: wardrobeItem.name,
      image: wardrobeItem.flat_lay_url || wardrobeItem.image_url || undefined,
      brand: wardrobeItem.brand,
      price: wardrobeItem.price,
      wardrobeItemId: wardrobeItem.id,
      source: 'wardrobe',
      category: wardrobeItemCategory(wardrobeItem),
      acceptedSuggestion: false,
      ownershipSource: 'owned',
    });
    setSelectedWebResults(previous => {
      const next = { ...previous };
      delete next[itemIndex];
      return next;
    });
    setExpandedIndex(itemIndex);
  };

  const handleSelectAddSlotWardrobe = (slot: string, wardrobeItem: SavedWardrobeItem) => {
    const addIndex = outfit.items.length;
    onSwapItem(addIndex, {
      id: `wardrobe-${wardrobeItem.id}-${Date.now()}`,
      name: wardrobeItem.name,
      image: wardrobeItem.flat_lay_url || wardrobeItem.image_url || undefined,
      brand: wardrobeItem.brand,
      price: wardrobeItem.price,
      wardrobeItemId: wardrobeItem.id,
      source: 'wardrobe',
      category: wardrobeItemCategory(wardrobeItem),
      acceptedSuggestion: false,
      ownershipSource: 'owned',
    });
    setSelectedWebResults(previous => {
      const next = { ...previous };
      delete next[addIndex];
      return next;
    });
    setExpandedAddSlot(null);
    setExpandedIndex(addIndex);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <GestureHandlerRootView style={styles.container}>
        <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{headerTitle}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <X size={22} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
          <OutfitCollage
            outfit={displayOutfit}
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

          {categoryAwareItems.map((item, index) => {
            const isSuggestion = item.source === 'suggestion';
            const isExpanded = expandedIndex === index;
            const category = item.category || inferCategory(item.name);
            const candidates = wardrobeMatchResults[`item:${index}`] ?? getFilteredWardrobe(category);
            const rankedCandidates = isExpanded ? rankCandidates(index, candidates) : [];
            const categoryDisplay = category ? CATEGORY_DISPLAY[category] : 'items';
            const selectedWebResult = selectedWebResults[index];
            const hasSearchedWeb = searchResults[index] !== undefined;

            return (
              <Swipeable
                key={item.id}
                overshootRight={false}
                renderRightActions={onRemoveItem ? () => (
                  <TouchableOpacity
                    style={styles.deleteAction}
                    onPress={() => onRemoveItem(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.name} from this outfit`}
                  >
                    <Trash2 size={20} color={colors.white} />
                    <Text style={styles.deleteActionText}>Remove</Text>
                  </TouchableOpacity>
                ) : undefined}
              >
                <View style={styles.itemRow}>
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
                      {isSuggestion
                        ? item.acceptedSuggestion ? 'Accepted suggestion' : 'Suggestion'
                        : 'From wardrobe'}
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
                        onPress={() => handleFindItem(index, item.name)}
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
                      onPress={() => handleFindItem(index, item.name)}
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

                {isExpanded && (
                  <View style={styles.wardrobePicker}>
                    <View style={styles.pickerHeaderRow}>
                      <Text style={styles.pickerLabel}>From your wardrobe</Text>
                      <TouchableOpacity
                        style={styles.pickerTextButton}
                        onPress={() => setExpandedIndex(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Close replacement options"
                      >
                        <Text style={styles.pickerTextButtonText}>Done</Text>
                      </TouchableOpacity>
                    </View>
                    {rankedCandidates.length ? (
                      <FlatList
                        data={rankedCandidates}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyExtractor={ranked => ranked.item.id}
                        contentContainerStyle={styles.pickerList}
                        renderItem={({ item: { item: wi, lessIdeal } }) => (
                          <TouchableOpacity
                            style={styles.pickerItem}
                            onPress={() => handleSelectReplacement(index, wi)}
                            accessibilityRole="button"
                            accessibilityLabel={`Use ${wi.name} from your wardrobe${lessIdeal ? ', less ideal for this day' : ''}`}
                          >
                            <Image
                              source={{ uri: wi.flat_lay_url || wi.image_url }}
                              style={[styles.pickerImage, lessIdeal && styles.pickerImageLessIdeal]}
                            />
                            <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                            {renderLessIdeal(lessIdeal)}
                          </TouchableOpacity>
                        )}
                      />
                    ) : (
                      <Text style={styles.noResults}>No strong wardrobe matches found</Text>
                    )}

                    <View style={styles.pickerHeaderRow}>
                      <Text style={styles.pickerLabel}>Recommended {categoryDisplay} for this look</Text>
                      <TouchableOpacity
                        style={styles.refreshButton}
                        onPress={() => searchForItemIndex(index, hasSearchedWeb)}
                        disabled={searchingIndex === index}
                        accessibilityRole="button"
                        accessibilityLabel={`${hasSearchedWeb ? 'Refresh' : 'Search web for'} recommended ${categoryDisplay}`}
                      >
                        <Search size={13} color={colors.primary} />
                        <Text style={styles.refreshButtonText}>{hasSearchedWeb ? 'Refresh' : 'Search web'}</Text>
                      </TouchableOpacity>
                    </View>
                    {searchingIndex === index ? (
                      <View style={styles.searchLoading}>
                        <AppSpinner size={16} color={colors.primary} />
                        <Text style={styles.searchLoadingText}>Finding matching options...</Text>
                      </View>
                    ) : searchResults[index]?.length ? (
                      <>
                        <FlatList
                          data={searchResults[index]}
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          keyExtractor={sr => sr.id}
                          contentContainerStyle={styles.pickerList}
                          renderItem={({ item: sr }) => {
                            const selected = selectedWebResult?.id === sr.id;
                            return (
                              <TouchableOpacity
                                style={[styles.pickerItem, selected && styles.pickerItemSelected]}
                                onPress={() => handleSelectSearchResult(index, sr)}
                                accessibilityRole="button"
                                accessibilityLabel={`Use ${sr.title}`}
                              >
                                <View>
                                  {sr.image ? (
                                    <Image source={{ uri: sr.image }} style={styles.pickerImage} />
                                  ) : (
                                    <View style={[styles.pickerImage, styles.pickerImagePlaceholder]}>
                                      <Search size={16} color={colors.text.secondary} />
                                    </View>
                                  )}
                                  {selected ? (
                                    <View style={styles.selectedBadge}><Check size={11} color="#fff" /></View>
                                  ) : null}
                                </View>
                                <Text style={styles.pickerName} numberOfLines={1}>{sr.title}</Text>
                                {sr.price ? <Text style={styles.pickerPrice}>{sr.price}</Text> : null}
                              </TouchableOpacity>
                            );
                          }}
                        />
                        {searchResults[index].length < 3 ? (
                          <Text style={styles.qualityNote}>Only strong matches are shown.</Text>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.noResults}>No strong matches found. Tap Refresh to try new options.</Text>
                    )}
                    {selectedWebResult ? (
                      <TouchableOpacity
                        style={styles.saveSelectedButton}
                        onPress={() => offerSaveToWardrobe(selectedWebResult)}
                        accessibilityRole="button"
                        accessibilityLabel={`Save ${selectedWebResult.title} to wardrobe`}
                      >
                        <Plus size={14} color={colors.primary} />
                        <Text style={styles.saveSelectedButtonText}>Save selected item to wardrobe</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
                </View>
              </Swipeable>
            );
          })}

          {completionSlots.length || showOptionalOuterwear ? (
            <View style={styles.addSection}>
              {completionSlots.length ? (
                <Text style={styles.sectionTitle}>Complete the look</Text>
              ) : null}
              {[...completionSlots, ...(showOptionalOuterwear ? ['outerwear'] : [])].map((slot) => {
                const slotCategory = SLOT_TO_CATEGORY[slot];
                const expanded = expandedAddSlot === slot;
                const candidates = wardrobeMatchResults[`slot:${slot}`] ?? getFilteredWardrobe(slotCategory);
                const rankedCandidates = expanded ? rankCandidates(categoryAwareItems.length, candidates) : [];
                const isSearching = searchingSlot === slot;
                const slotSearchResults = addSearchResults[slot];
                const isOptionalOuterwear = slot === 'outerwear';
                const slotDisplay = CATEGORY_DISPLAY[slotCategory] || slot;

                return (
                  <React.Fragment key={slot}>
                  {isOptionalOuterwear ? (
                    <View style={styles.optionalHeader}>
                      <Text style={styles.optionalTitle}>Optional add</Text>
                      <Text style={styles.optionalHint}>Add a matching outer layer when you want one.</Text>
                    </View>
                  ) : null}
                  <View style={styles.addRow}>
                    <TouchableOpacity
                      style={styles.addButton}
                      onPress={() => {
                        if (expanded) setExpandedAddSlot(null);
                        else handleOpenSlot(slot);
                      }}
                    >
                      <Plus size={15} color={colors.primary} />
                      <Text style={styles.addButtonText}>
                        {slot === 'set'
                          ? 'Find matching set'
                          : isOptionalOuterwear
                            ? 'Add matching outerwear'
                            : `Find ${slot}`}
                      </Text>
                    </TouchableOpacity>
                    {expanded ? (
                      <View style={styles.wardrobePicker}>
                        <View style={styles.pickerHeaderRow}>
                          <Text style={styles.pickerLabel}>From your wardrobe</Text>
                          <TouchableOpacity
                            style={styles.pickerTextButton}
                            onPress={() => setExpandedAddSlot(null)}
                            accessibilityRole="button"
                            accessibilityLabel={`Close ${slotDisplay} options`}
                          >
                            <Text style={styles.pickerTextButtonText}>Done</Text>
                          </TouchableOpacity>
                        </View>
                        {rankedCandidates.length ? (
                          <FlatList
                            data={rankedCandidates}
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            keyExtractor={(ranked) => ranked.item.id}
                            contentContainerStyle={styles.pickerList}
                            renderItem={({ item: { item: wi, lessIdeal } }) => (
                              <TouchableOpacity
                                style={styles.pickerItem}
                                onPress={() => handleSelectAddSlotWardrobe(slot, wi)}
                                accessibilityRole="button"
                                accessibilityLabel={`Use ${wi.name} from your wardrobe${lessIdeal ? ', less ideal for this day' : ''}`}
                              >
                                <Image
                                  source={{ uri: wi.flat_lay_url || wi.image_url }}
                                  style={[styles.pickerImage, lessIdeal && styles.pickerImageLessIdeal]}
                                />
                                <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                                {renderLessIdeal(lessIdeal)}
                              </TouchableOpacity>
                            )}
                          />
                        ) : (
                          <Text style={styles.noResults}>No strong wardrobe matches found</Text>
                        )}

                        <View style={styles.pickerHeaderRow}>
                          <Text style={styles.pickerLabel}>Recommended {slotDisplay} for this look</Text>
                          <TouchableOpacity
                            style={styles.refreshButton}
                            onPress={() => handleSearchForSlot(slot, slotSearchResults !== undefined)}
                            disabled={isSearching}
                            accessibilityRole="button"
                            accessibilityLabel={`${slotSearchResults === undefined ? 'Search web for' : 'Refresh'} ${slotDisplay}`}
                          >
                            <Search size={13} color={colors.primary} />
                            <Text style={styles.refreshButtonText}>
                              {slotSearchResults === undefined ? 'Search web' : 'Refresh'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        {isSearching ? (
                          <View style={styles.searchLoading}>
                            <AppSpinner size={16} color={colors.primary} />
                            <Text style={styles.searchLoadingText}>Finding matching options...</Text>
                          </View>
                        ) : slotSearchResults?.length ? (
                          <>
                            <FlatList
                              data={slotSearchResults}
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              keyExtractor={(sr) => sr.id}
                              contentContainerStyle={styles.pickerList}
                              renderItem={({ item: sr }) => (
                                <TouchableOpacity
                                  style={styles.pickerItem}
                                  onPress={() => handleSelectAddSlotResult(slot, sr)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Use ${sr.title}`}
                                >
                                  {sr.image ? (
                                    <Image source={{ uri: sr.image }} style={styles.pickerImage} />
                                  ) : (
                                    <View style={[styles.pickerImage, styles.pickerImagePlaceholder]}>
                                      <Search size={16} color={colors.text.secondary} />
                                    </View>
                                  )}
                                  <Text style={styles.pickerName} numberOfLines={1}>{sr.title}</Text>
                                  {sr.price ? <Text style={styles.pickerPrice}>{sr.price}</Text> : null}
                                </TouchableOpacity>
                              )}
                            />
                            {slotSearchResults.length < 3 ? (
                              <Text style={styles.qualityNote}>Only strong matches are shown.</Text>
                            ) : null}
                          </>
                        ) : slotSearchResults !== undefined ? (
                          <Text style={styles.noResults}>No strong matches found. Tap Refresh to try new options.</Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  </React.Fragment>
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
      </GestureHandlerRootView>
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
  deleteAction: {
    width: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.error,
  },
  deleteActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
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
    backgroundColor: colors.primary,
    minHeight: 44,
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
  pickerHeaderRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pickerTextButton: {
    minWidth: 52,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerTextButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  refreshButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  refreshButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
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
  pickerItemSelected: {
    borderRadius: 12,
    backgroundColor: 'rgba(121, 40, 202, 0.08)',
    paddingVertical: 4,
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
  pickerImageLessIdeal: {
    opacity: 0.6
  },
  pickerLessIdeal: {
    fontSize: 9,
    color: colors.text.secondary,
    fontStyle: 'italic',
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
  selectedBadge: {
    position: 'absolute',
    right: -3,
    top: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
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
  qualityNote: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  saveSelectedButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  saveSelectedButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  addSection: {
    gap: 12
  },
  addRow: {
    paddingHorizontal: 20
  },
  optionalHeader: {
    paddingHorizontal: 20,
    gap: 3,
  },
  optionalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  optionalHint: {
    fontSize: 12,
    color: colors.text.secondary,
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
