import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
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
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { X, Search, Plus, ChevronRight, Calendar, Check, Eye, ShoppingBag, Shirt, Trash2 } from 'lucide-react-native';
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
import { useRankedSwapCandidates } from './useRankedSwapCandidates';
import {
  ACCESSORY_KINDS,
  accessoryKindFromText,
  accessoryKindInfo,
  accessoryKindOf,
  type AccessoryKind,
} from '../../wardrobe/accessoryKind';
import EdgeSwipeBack from '../../../components/navigation/EdgeSwipeBack';
import type { DayRequirement } from '../../stylist/types';

// Maps validateOutfit's missingSlots words ('top' | 'bottoms' | 'shoes') to
// WardrobeCategory values used by wardrobeItemCategory and the swap candidate filter.
const SLOT_TO_CATEGORY: Record<string, string> = {
  set: 'outfit_set',
  dress: 'dresses',
  top: 'tops',
  bottoms: 'bottoms',
  shoes: 'footwear',
  outerwear: 'outerwear',
};

/** Accessory slots ("acc:bag", "acc:necklace") add an accessory of that kind. */
const ACC_PREFIX = 'acc:';
/** Online picks shown per batch, and the most fetched in the one search (its biggest batch). */
const WEB_PICKS_PER_BATCH = 12;
const WEB_PICKS_MAX = 60;
const slotCategory = (slot: string): string => (slot.startsWith(ACC_PREFIX) ? 'accessories' : SLOT_TO_CATEGORY[slot]);
const slotKind = (slot: string | null): AccessoryKind | null =>
  slot && slot.startsWith(ACC_PREFIX) ? (slot.slice(ACC_PREFIX.length) as AccessoryKind) : null;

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
  /** One button that sends the whole outfit to the Try On canvas. */
  onTryOnOutfit?: () => void;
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
  onTryOnOutfit,
  searchGenderToken,
  dayRequirement,
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  /** How many of a swapped item's online picks are shown ("More" reveals the next batch). */
  const [webVisible, setWebVisible] = useState<Record<number, number>>({});
  const showMoreWebPicks = useCallback((index: number) => {
    setWebVisible(previous => ({ ...previous, [index]: (previous[index] ?? WEB_PICKS_PER_BATCH) + WEB_PICKS_PER_BATCH }));
  }, []);
  /** Scrolls the swap panel into view once, when a photo's swap button opens it. */
  const scrollRef = useRef<ScrollView>(null);
  const scrollToPanel = useRef(false);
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

  /**
   * Online picks for a swap: one search for the full batch (up to 60). "More"
   * then reveals them a batch at a time without searching again.
   */
  const searchForItemIndex = useCallback(async (index: number) => {
    const item = categoryAwareItems[index];
    const expectedCategory = item?.category || inferCategory(item?.name || '');
    if (!expectedCategory) return;
    setSearchingIndex(index);
    try {
      const response = await outfitMatchingService.findWebMatches({
        outfit,
        targetCategory: expectedCategory,
        targetIndex: index,
        genderToken: searchGenderToken,
        wardrobeItems,
        // Swapping: "Find similar online" means pieces like this one.
        similarToTarget: true,
        maxResults: WEB_PICKS_MAX,
        enoughResults: WEB_PICKS_PER_BATCH,
      });
      setWebVisible(previous => ({ ...previous, [index]: WEB_PICKS_PER_BATCH }));
      setSearchResults(previous => ({ ...previous, [index]: response.results }));
      setMatchQuality(previous => ({ ...previous, [`item:${index}`]: response.quality }));
    } catch (err) {
      console.error('Find item search failed:', err);
      setSearchResults(previous => ({ ...previous, [index]: [] }));
    } finally {
      setSearchingIndex(null);
    }
  }, [categoryAwareItems, outfit, searchGenderToken, wardrobeItems]);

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
    setWebVisible(previous => ({ ...previous, [index]: WEB_PICKS_PER_BATCH }));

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
      const expectedCategory = slotCategory(slot) as OutfitItem['category'];
      const prior = addSearchResults[slot] || [];
      const response = await outfitMatchingService.findWebMatches({
        outfit,
        targetCategory: expectedCategory,
        genderToken: searchGenderToken,
        wardrobeItems,
        excludedProductKeys: refresh ? prior.map(result => result.productId || result.url || result.id) : [],
        refresh,
        accessoryKind: slotKind(slot),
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
    const expectedCategory = slotCategory(slot) as OutfitItem['category'];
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
      accessoryKind: slotKind(slot),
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
      category: slotCategory(slot) as OutfitItem['category'],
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

  // Best matches first: each candidate is scored as the outfit with it swapped
  // in. Rule-breaking pieces go last with a "less ideal" label, never hidden.
  // Only the open slot is ranked, and only when its inputs change.
  const expandedItem = expandedIndex !== null ? categoryAwareItems[expandedIndex] : undefined;
  const expandedCategory = expandedItem ? expandedItem.category || inferCategory(expandedItem.name) : undefined;
  // A bag is swapped for a bag, sunglasses for sunglasses.
  const expandedKind = useMemo(() => {
    if (!expandedItem || expandedCategory !== 'accessories') return null;
    const saved = wardrobeItems.find(wi => wi.id === expandedItem.wardrobeItemId);
    return (saved ? accessoryKindOf(saved) : null) ?? accessoryKindFromText(expandedItem.name);
  }, [expandedCategory, expandedItem, wardrobeItems]);
  const rankedItemCandidates = useRankedSwapCandidates({
    accessoryKind: expandedKind,
    slotIndex: expandedItem ? expandedIndex : null,
    category: expandedCategory,
    matchResults: expandedIndex !== null ? wardrobeMatchResults[`item:${expandedIndex}`] : undefined,
    outfitItems: categoryAwareItems,
    wardrobeItems,
    req: dayRequirement,
  });
  const rankedSlotCandidates = useRankedSwapCandidates({
    accessoryKind: slotKind(expandedAddSlot),
    slotIndex: expandedAddSlot ? categoryAwareItems.length : null,
    category: expandedAddSlot ? slotCategory(expandedAddSlot) : undefined,
    matchResults: expandedAddSlot ? wardrobeMatchResults[`slot:${expandedAddSlot}`] : undefined,
    outfitItems: categoryAwareItems,
    wardrobeItems,
    req: dayRequirement,
  });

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

  /** The wardrobe and web options for an add slot (a missing piece, outerwear or an accessory). */
  const renderSlotPicker = (slot: string) => {
    const slotCat = slotCategory(slot);
    const kind = slotKind(slot);
    const rankedCandidates = expandedAddSlot === slot ? rankedSlotCandidates : [];
    const isSearching = searchingSlot === slot;
    const slotSearchResults = addSearchResults[slot];
    const slotDisplay = kind ? accessoryKindInfo(kind).plural : CATEGORY_DISPLAY[slotCat] || slot;
    return (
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
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <GestureHandlerRootView style={styles.container}>
        {/* Swaps and removals apply to the outfit as they happen, so leaving loses nothing: no guard. */}
        <EdgeSwipeBack onBack={onClose}>
        <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{headerTitle}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <X size={22} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView ref={scrollRef} style={styles.body} contentContainerStyle={styles.bodyContent}>
          <OutfitCollage
            outfit={displayOutfit}
            dateLabel={dateKey}
            whiteBackground
            editMode
            onSuggestionPress={(item) => {
              const idx = outfit.items.findIndex(i => i.id === item.id);
              if (idx < 0) return;
              scrollToPanel.current = true;
              handleFindItem(idx, item.name);
            }}
            onItemSwap={(item) => {
              const idx = outfit.items.findIndex(i => i.id === item.id);
              if (idx < 0) return;
              scrollToPanel.current = true;
              handleFindItem(idx, item.name);
            }}
            {...(onViewItem ? { onItemPress: (item: OutfitItem) => onViewItem(item) } : {})}
            onSave={onSave}
            isSaved={isSaved}
          />

          {/* Swapping happens here, right under the look, in a card that matches it. */}
          {expandedIndex !== null && categoryAwareItems[expandedIndex] ? (() => {
            const index = expandedIndex;
            const item = categoryAwareItems[index];
            const isSuggestion = item.source === 'suggestion';
            const category = item.category || inferCategory(item.name);
            const rankedCandidates = rankedItemCandidates;
            const categoryDisplay = category ? CATEGORY_DISPLAY[category] : 'items';
            const selectedWebResult = selectedWebResults[index];
            const hasSearchedWeb = searchResults[index] !== undefined;
            const allWebResults = searchResults[index] ?? [];
            const webResults = allWebResults.slice(0, webVisible[index] ?? WEB_PICKS_PER_BATCH);
            const moreHidden = allWebResults.length - webResults.length;
            const renderTile = (key: string, uri: string | undefined, label: string, onPress: () => void, opts: { faded?: boolean; selected?: boolean; price?: string; a11y: string; badge?: React.ReactNode }) => (
              <TouchableOpacity key={key} style={styles.swapTile} onPress={onPress} accessibilityRole="button" accessibilityLabel={opts.a11y}>
                <View style={[styles.swapTileMedia, opts.selected && styles.swapTileMediaSelected]}>
                  {uri ? (
                    <Image source={{ uri }} style={[styles.swapTileImage, opts.faded && styles.pickerImageLessIdeal]} resizeMode="contain" />
                  ) : (
                    <Search size={16} color={colors.text.tertiary} />
                  )}
                  {opts.selected ? <View style={styles.swapSelectedBadge}><Check size={11} color="#fff" /></View> : null}
                </View>
                <Text style={styles.swapTileName} numberOfLines={1}>{label}</Text>
                {opts.price ? <Text style={styles.swapTilePrice}>{opts.price}</Text> : null}
                {opts.badge}
              </TouchableOpacity>
            );
            return (
              <View
                style={styles.swapCard}
                onLayout={event => {
                  if (!scrollToPanel.current) return;
                  scrollToPanel.current = false;
                  scrollRef.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - 12), animated: true });
                }}
              >
                <View style={styles.swapHeader}>
                  <View style={styles.swapHeaderText}>
                    <Text style={styles.swapEyebrow}>{isSuggestion ? 'Find this piece' : 'Swap this piece'}</Text>
                    <Text style={styles.swapTitle} numberOfLines={1}>{item.name}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.pickerTextButton}
                    onPress={() => setExpandedIndex(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Close replacement options"
                  >
                    <Text style={styles.swapDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.swapSectionLabel}>From your wardrobe</Text>
                {rankedCandidates.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swapTileRow}>
                    {rankedCandidates.map(({ item: wi, lessIdeal }) => renderTile(
                      wi.id,
                      wi.flat_lay_url || wi.image_url,
                      wi.name,
                      () => handleSelectReplacement(index, wi),
                      {
                        faded: lessIdeal,
                        a11y: `Use ${wi.name} from your wardrobe${lessIdeal ? ', less ideal for this day' : ''}`,
                        badge: renderLessIdeal(lessIdeal),
                      },
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={styles.swapEmpty}>Nothing else in your wardrobe fits this look.</Text>
                )}

                <View style={styles.swapDivider} />
                {!hasSearchedWeb && searchingIndex !== index ? (
                  <TouchableOpacity
                    style={styles.swapRow}
                    onPress={() => searchForItemIndex(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`Find similar ${categoryDisplay} online`}
                  >
                    <Search size={16} color={colors.text.primary} />
                    <Text style={styles.swapRowText}>Find similar online</Text>
                    <ChevronRight size={16} color={colors.text.tertiary} />
                  </TouchableOpacity>
                ) : (
                  <>
                    <Text style={styles.swapSectionLabel}>Online picks</Text>
                    {searchingIndex === index ? (
                      <View style={styles.searchLoading}>
                        <AppSpinner size={16} color={colors.primary} />
                        <Text style={styles.searchLoadingText}>Finding matching options…</Text>
                      </View>
                    ) : webResults.length ? (
                      <>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swapTileRow}>
                        {webResults.map(sr => renderTile(
                          sr.id,
                          sr.image,
                          sr.title,
                          () => handleSelectSearchResult(index, sr),
                          { selected: selectedWebResult?.id === sr.id, price: sr.price, a11y: `Use ${sr.title}` },
                        ))}
                        {/* "More" sits after the last pick and reveals the next batch (no new search). */}
                        {moreHidden > 0 ? (
                          <TouchableOpacity
                            style={[styles.swapTile, styles.swapMoreTile]}
                            onPress={() => showMoreWebPicks(index)}
                            accessibilityRole="button"
                            accessibilityLabel={`Show ${Math.min(moreHidden, WEB_PICKS_PER_BATCH)} more ${categoryDisplay}`}
                          >
                            <View style={[styles.swapTileMedia, styles.swapMoreMedia]}>
                              <Plus size={20} color={colors.text.primary} />
                            </View>
                            <Text style={styles.swapMoreText}>More</Text>
                          </TouchableOpacity>
                        ) : allWebResults.length > WEB_PICKS_PER_BATCH ? (
                          <View style={[styles.swapTile, styles.swapMoreTile]}>
                            <View style={[styles.swapTileMedia, styles.swapMoreMedia]}>
                              <Text style={styles.swapMoreEndText}>That's everything I found</Text>
                            </View>
                          </View>
                        ) : null}
                      </ScrollView>
                      {webResults.length < 3 ? <Text style={styles.swapEmpty}>Only strong matches are shown.</Text> : null}
                      </>
                    ) : (
                      <Text style={styles.swapEmpty}>No close matches online right now.</Text>
                    )}
                    {selectedWebResult ? (
                      <TouchableOpacity
                        style={styles.swapRow}
                        onPress={() => offerSaveToWardrobe(selectedWebResult)}
                        accessibilityRole="button"
                        accessibilityLabel={`Save ${selectedWebResult.title} to wardrobe`}
                      >
                        <Plus size={16} color={colors.text.primary} />
                        <Text style={styles.swapRowText}>Save selected item to wardrobe</Text>
                      </TouchableOpacity>
                    ) : null}
                  </>
                )}

                {onRemoveItem ? (
                  <>
                    <View style={styles.swapDivider} />
                    <TouchableOpacity
                      style={styles.swapRow}
                      onPress={() => {
                        setExpandedIndex(null);
                        onRemoveItem(index);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.name} from this outfit`}
                    >
                      <Trash2 size={16} color={colors.text.secondary} />
                      <Text style={[styles.swapRowText, styles.swapRowTextMuted]}>Remove from outfit</Text>
                    </TouchableOpacity>
                  </>
                ) : null}
              </View>
            );
          })() : null}

          {completionSlots.length || showOptionalOuterwear ? (
            <View style={styles.addSection}>
              {completionSlots.length ? (
                <Text style={styles.sectionTitle}>Complete the look</Text>
              ) : null}
              {[...completionSlots, ...(showOptionalOuterwear ? ['outerwear'] : [])].map((slot) => {
                const expanded = expandedAddSlot === slot;
                const isOptionalOuterwear = slot === 'outerwear';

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
                    {expanded ? renderSlotPicker(slot) : null}
                  </View>
                  </React.Fragment>
                );
              })}
            </View>
          ) : null}
          {/* Add accessories of any kind: a bag, shades, jewellery … (more than one is fine). */}
          <View style={styles.addSection}>
            <View style={styles.optionalHeader}>
              <Text style={styles.optionalTitle}>Accessories</Text>
              <Text style={styles.optionalHint}>Finish the look with a bag, shades or jewellery.</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accessoryChipRow}>
              {ACCESSORY_KINDS.map(({ kind, label }) => {
                const slot = `${ACC_PREFIX}${kind}`;
                const active = expandedAddSlot === slot;
                return (
                  <TouchableOpacity
                    key={slot}
                    style={[styles.accessoryChip, active && styles.accessoryChipActive]}
                    onPress={() => (active ? setExpandedAddSlot(null) : handleOpenSlot(slot))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Add ${label.toLowerCase()}`}
                  >
                    <Plus size={14} color={active ? colors.background.main : colors.text.primary} />
                    <Text style={[styles.accessoryChipText, active && styles.accessoryChipTextActive]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {slotKind(expandedAddSlot) ? (
              <View style={styles.addRow}>{renderSlotPicker(expandedAddSlot!)}</View>
            ) : null}
          </View>
        </ScrollView>

        <View style={[styles.footer, onTryOnOutfit ? styles.footerRow : null]}>
          {onTryOnOutfit ? (
            <TouchableOpacity
              style={styles.tryOnOutfitButton}
              onPress={onTryOnOutfit}
              accessibilityRole="button"
              accessibilityLabel="Try on this outfit"
            >
              <Shirt size={18} color={colors.text.primary} />
              <Text style={styles.tryOnOutfitButtonText}>Try on outfit</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.saveButton, onTryOnOutfit ? styles.footerButtonFlex : null, isSaved && styles.saveButtonSaved]}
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
        </EdgeSwipeBack>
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
  // Swap card: matches the outfit card above (16pt margins, 20pt corners, soft shadow).
  swapCard: {
    marginHorizontal: 16,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: 20,
    backgroundColor: colors.background.main,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3
  },
  swapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56
  },
  swapHeaderText: {
    flex: 1,
    gap: 2
  },
  swapEyebrow: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.text.tertiary
  },
  swapTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  swapDoneText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  swapSectionLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary,
    marginTop: 4,
    marginBottom: 10
  },
  swapTileRow: {
    gap: 12,
    paddingBottom: 4
  },
  swapTile: {
    width: 76,
    gap: 6
  },
  swapTileMedia: {
    width: 76,
    height: 76,
    borderRadius: 14,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  swapTileMediaSelected: {
    borderWidth: 2,
    borderColor: colors.text.primary
  },
  swapSelectedBadge: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.text.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  swapMoreTile: {
    alignItems: 'center'
  },
  swapMoreMedia: {
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.border.light,
    borderStyle: 'dashed',
    paddingHorizontal: 8
  },
  swapMoreText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.primary
  },
  swapMoreEndText: {
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
    color: colors.text.tertiary
  },
  swapTileImage: {
    width: '86%',
    height: '86%'
  },
  swapTileName: {
    fontSize: 11,
    color: colors.text.secondary
  },
  swapTilePrice: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text.primary
  },
  swapEmpty: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.tertiary,
    paddingBottom: 8
  },
  swapDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border.light,
    marginTop: 12
  },
  swapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48
  },
  swapRowText: {
    flex: 1,
    fontSize: 15,
    color: colors.text.primary
  },
  swapRowTextMuted: {
    color: colors.text.secondary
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
  accessoryChipRow: {
    paddingHorizontal: 20,
    gap: 8
  },
  accessoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.main
  },
  accessoryChipActive: {
    backgroundColor: colors.text.primary,
    borderColor: colors.text.primary
  },
  accessoryChipText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary
  },
  accessoryChipTextActive: {
    color: colors.background.main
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
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footerButtonFlex: {
    flex: 1,
  },
  tryOnOutfitButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.text.primary,
    backgroundColor: '#fff',
  },
  tryOnOutfitButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
  },
});
