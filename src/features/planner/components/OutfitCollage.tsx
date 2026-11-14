import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { Plus, Check, RefreshCw, Pin } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { PlannedOutfit, OutfitItem } from '../types';
import { pinIdOf } from '../pinId';

interface OutfitCollageProps {
  outfit: PlannedOutfit;
  dateLabel: string;
  compact?: boolean;
  whiteBackground?: boolean;
  onItemPress?: (item: OutfitItem, index: number) => void;
  onItemSwap?: (item: OutfitItem, index: number) => void;
  onCollagePress?: () => void;
  onSuggestionPress?: (item: OutfitItem) => void;
  onSave?: () => void;
  isSaved?: boolean;
  editMode?: boolean;
  /** Kept ("Keep this piece") ids: wardrobeItemId, else item id. */
  pinnedItemIds?: string[];
  /** When given, wardrobe tiles show a "Keep this piece" toggle. */
  onTogglePin?: (item: OutfitItem, index: number) => void;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_PADDING = 16;
const ITEM_SIZE = SCREEN_WIDTH * 0.38;

export const OutfitCollage: React.FC<OutfitCollageProps> = ({
  outfit,
  dateLabel,
  onItemPress,
  onItemSwap,
  onCollagePress,
  onSuggestionPress,
  onSave,
  isSaved = false,
  editMode = false,
  pinnedItemIds,
  onTogglePin,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);

  // Only YYYY-MM-DD labels are formatted; anything else is hidden.
  const formattedDate = React.useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateLabel)) return null;
    const d = new Date(dateLabel + 'T12:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }, [dateLabel]);

  const totalItems = outfit.items.length;
  const visibleCount = Math.min(totalItems, 3); // max 3 dots

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / (ITEM_SIZE + 12));
    if (idx !== activeIndex) setActiveIndex(idx);
  };

  const renderItem = (item: OutfitItem, index: number) => {
    const isSuggestion = item.source === 'suggestion' && !item.image;

    const card = (
      <View style={styles.itemCard}>
        <View style={styles.itemMedia}>
          {item.image ? (
            <Image
              source={{ uri: item.image }}
              style={styles.itemImage}
              resizeMode="contain"
            />
          ) : isSuggestion ? (
            <View style={styles.suggestionCard}>
              <Plus size={24} color={colors.text.secondary} />
            </View>
          ) : (
            <View style={styles.placeholderCard}>
              <Text style={styles.placeholderLetter}>{item.name.charAt(0)}</Text>
            </View>
          )}
          {onItemSwap && item.image ? (
            <TouchableOpacity
              style={styles.itemSwapButton}
              onPress={() => onItemSwap(item, index)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Swap ${item.name}`}
            >
              <RefreshCw size={15} color={colors.text.primary} />
            </TouchableOpacity>
          ) : null}
          {onTogglePin && item.source === 'wardrobe' ? (() => {
            const kept = pinnedItemIds?.includes(pinIdOf(item)) ?? false;
            return (
              <TouchableOpacity
                style={[styles.itemPinButton, kept && styles.itemPinButtonActive]}
                onPress={() => onTogglePin(item, index)}
                activeOpacity={0.75}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityState={{ selected: kept }}
                accessibilityLabel={`Keep this piece: ${item.name}`}
              >
                <Pin size={14} color={kept ? '#fff' : colors.text.primary} />
              </TouchableOpacity>
            );
          })() : null}
        </View>
        <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
      </View>
    );

    if (isSuggestion && onSuggestionPress) {
      return (
        <TouchableOpacity key={item.id} activeOpacity={0.7} onPress={() => onSuggestionPress(item)}>
          {card}
        </TouchableOpacity>
      );
    }

    if (onItemPress && item.image) {
      return (
        <TouchableOpacity key={item.id} activeOpacity={0.8} onPress={() => onItemPress(item, index)}>
          {card}
        </TouchableOpacity>
      );
    }

    return <View key={item.id}>{card}</View>;
  };

  // Compute dot count: one per item, max 5
  const dotCount = Math.min(totalItems, 5);

  const content = (
    <View style={styles.card}>
      {/* Header row: outfit name + save check */}
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          {formattedDate ? <Text style={styles.dateLabel}>{formattedDate}</Text> : null}
          <Text style={styles.outfitName} numberOfLines={1}>{outfit.name}</Text>
          <Text style={styles.meta}>{totalItems} item{totalItems !== 1 ? 's' : ''}</Text>
        </View>
        {onSave ? (
          <TouchableOpacity
            style={[styles.saveCheck, isSaved && styles.saveCheckActive]}
            onPress={onSave}
            activeOpacity={0.7}
            disabled={isSaved}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? 'Saved to planner' : 'Save to planner'}
            accessibilityState={{ disabled: isSaved }}
          >
            <Check size={18} color={isSaved ? '#fff' : colors.text.secondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Scrollable items */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        decelerationRate="fast"
        snapToInterval={ITEM_SIZE + 12}
      >
        {outfit.items.map((item, index) => renderItem(item, index))}
      </ScrollView>

      {/* Scroll dots */}
      {totalItems > 2 && (
        <View style={styles.dotsRow}>
          {Array.from({ length: dotCount }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                i === Math.min(activeIndex, dotCount - 1) && styles.dotActive,
              ]}
            />
          ))}
        </View>
      )}

      {/* Styling rationale */}
      {outfit.rationale ? (
        <View style={styles.rationaleContainer}>
          <Text style={styles.rationaleText}>{outfit.rationale}</Text>
        </View>
      ) : null}

      {/* Completeness / clash nudges from the deterministic validator */}
      {outfit.missingSlots?.length ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Still needs: {outfit.missingSlots.join(', ')} — tap the card to complete it
          </Text>
        </View>
      ) : null}
      {outfit.clashWarning ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Heads up: {outfit.clashWarning} can compete — consider a neutral swap
          </Text>
        </View>
      ) : null}
      {outfit.duplicateSlots?.length ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Too many: {outfit.duplicateSlots.join(', ')} — tap the card to swap one out
          </Text>
        </View>
      ) : null}

      {/* Occasion tags */}
      {outfit.occasions?.length ? (
        <View style={styles.occasionRow}>
          {outfit.occasions.map((occ, i) => (
            <View key={i} style={styles.occasionTag}>
              <Text style={styles.occasionTagText}>{occ}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (onCollagePress) {
    return (
      <TouchableOpacity activeOpacity={0.9} onPress={onCollagePress}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: CARD_PADDING,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  headerText: {
    flex: 1,
  },
  dateLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  outfitName: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
  },
  meta: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 2,
  },
  saveCheck: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCheckActive: {
    backgroundColor: '#4CAF50',
  },
  scrollContent: {
    gap: 12,
    paddingHorizontal: 2,
  },
  itemCard: {
    width: ITEM_SIZE,
    gap: 6,
  },
  itemMedia: {
    width: ITEM_SIZE,
    height: ITEM_SIZE,
    position: 'relative',
  },
  itemImage: {
    width: ITEM_SIZE,
    height: ITEM_SIZE,
    borderRadius: 14,
    backgroundColor: '#f5f5f5',
  },
  suggestionCard: {
    width: ITEM_SIZE,
    height: ITEM_SIZE,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.015)',
  },
  placeholderCard: {
    width: ITEM_SIZE,
    height: ITEM_SIZE,
    borderRadius: 14,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderLetter: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  itemSwapButton: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  itemPinButton: {
    position: 'absolute',
    left: 6,
    top: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  itemPinButtonActive: {
    backgroundColor: colors.primary,
  },
  itemName: {
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginTop: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  dotActive: {
    backgroundColor: colors.text.primary,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rationaleContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.08)',
    paddingHorizontal: 2,
  },
  rationaleText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  validationRow: {
    marginTop: 8,
    backgroundColor: 'rgba(255,149,0,0.08)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  validationText: {
    fontSize: 12,
    color: '#B36B00',
    fontWeight: '600',
  },
  occasionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  occasionTag: {
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  occasionTagText: {
    fontSize: 11,
    color: colors.text.secondary,
    textTransform: 'capitalize',
  },
});
