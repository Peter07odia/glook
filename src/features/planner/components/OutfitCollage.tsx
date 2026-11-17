import React from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { Plus, Check, RefreshCcw, Pin } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { PlannedOutfit, OutfitItem } from '../types';
import { isPinnable, pinIdOf } from '../pinId';
import { optionalLayerLine } from '../optionalLayer';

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
  /** When given, the optional-layer line shows an "Add" button that wears the layer. */
  onAddOptionalLayer?: () => void;
}

const CARD_PADDING = 16;
/**
 * Complete-look grid: two columns up to four pieces, three from five.
 * Percentage widths and gutters (margins, which every RN version lays out)
 * leave a little slack so rounding never wraps a row early.
 */
const GRID = {
  two: { columns: 2, width: '48%', gutter: '3%' },
  three: { columns: 3, width: '31%', gutter: '2.5%' },
} as const;
export const gridFor = (count: number) => (count <= 4 ? GRID.two : GRID.three);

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
  onAddOptionalLayer,
}) => {
  const layerLine = optionalLayerLine(outfit);
  // Only YYYY-MM-DD labels are formatted; anything else is hidden.
  const formattedDate = React.useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateLabel)) return null;
    const d = new Date(dateLabel + 'T12:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }, [dateLabel]);

  const totalItems = outfit.items.length;
  const grid = gridFor(totalItems);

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
              <RefreshCcw size={15} color={colors.text.primary} />
            </TouchableOpacity>
          ) : null}
          {onTogglePin && isPinnable(item) ? (() => {
            const kept = pinnedItemIds?.includes(pinIdOf(item)) ?? false;
            return (
              <TouchableOpacity
                style={[styles.itemPinButton, kept && styles.itemPinButtonActive]}
                onPress={() => onTogglePin(item, index)}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="togglebutton"
                accessibilityState={{ checked: kept }}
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

    let tile = card;
    if (isSuggestion && onSuggestionPress) {
      tile = (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => onSuggestionPress(item)}
          accessibilityRole="button"
          accessibilityLabel={`Find ${item.name}`}
        >
          {card}
        </TouchableOpacity>
      );
    } else if (onItemPress && item.image) {
      tile = (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onItemPress(item, index)}
          accessibilityRole="button"
          accessibilityLabel={`View ${item.name}`}
        >
          {card}
        </TouchableOpacity>
      );
    }

    return (
      <View
        key={item.id}
        testID="outfit-collage-tile"
        style={[
          styles.tile,
          { width: grid.width, marginRight: index % grid.columns === grid.columns - 1 ? 0 : grid.gutter },
        ]}
      >
        {tile}
      </View>
    );
  };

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

      {/* Complete look: every piece at once, no swiping */}
      {totalItems > 0 ? (
        <View style={styles.grid}>
          {outfit.items.map((item, index) => renderItem(item, index))}
        </View>
      ) : null}

      {/* Optional layer: offered on days that need no outerwear */}
      {layerLine ? (
        <View style={styles.optionalLayerRow}>
          <Text style={styles.optionalLayerText} numberOfLines={2}>{layerLine}</Text>
          {onAddOptionalLayer ? (
            <TouchableOpacity
              style={styles.optionalLayerButton}
              onPress={onAddOptionalLayer}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Add the optional layer: ${outfit.optionalLayer!.name}`}
            >
              <Text style={styles.optionalLayerButtonText}>Add</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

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
  optionalLayerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  optionalLayerText: {
    flex: 1,
    fontSize: 13,
    color: colors.text.secondary,
  },
  optionalLayerButton: {
    marginLeft: 10,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.15)',
  },
  optionalLayerButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    paddingHorizontal: 2,
  },
  tile: {
    marginBottom: 10,
  },
  itemCard: {
    width: '100%',
    gap: 6,
  },
  itemMedia: {
    width: '100%',
    aspectRatio: 1,
    position: 'relative',
  },
  itemImage: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    backgroundColor: '#f5f5f5',
  },
  suggestionCard: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.015)',
  },
  placeholderCard: {
    width: '100%',
    height: '100%',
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
    width: 32,
    height: 32,
    borderRadius: 16,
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
