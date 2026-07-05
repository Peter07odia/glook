import React from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Check,
  Globe2,
  Heart,
  MoreHorizontal,
  RotateCcw,
  Shirt,
} from 'lucide-react-native';

import { wardrobePalette } from '../../constants/wardrobePalette';
import type { WardrobeItemViewModel } from '../../features/wardrobe/wardrobeLibrary';

export interface WardrobeItemCardProps {
  item: WardrobeItemViewModel;
  selecting: boolean;
  selected: boolean;
  onPress: (item: WardrobeItemViewModel) => void;
  onLongPress: (item: WardrobeItemViewModel) => void;
  onToggleSelection: (itemId: string) => void;
  onRetryPreparation: (item: WardrobeItemViewModel) => void;
  onOptionsPress: (item: WardrobeItemViewModel) => void;
}

const displayValue = (value: string): string => value
  .split(/[-_\s]+/)
  .filter(Boolean)
  .map(part => part.charAt(0).toUpperCase() + part.slice(1))
  .join(' ');

export function WardrobeItemCard({
  item,
  selecting,
  selected,
  onPress,
  onLongPress,
  onToggleSelection,
  onRetryPreparation,
  onOptionsPress,
}: WardrobeItemCardProps) {
  const flatLayStatus = item.flatLayStatus;
  const preparing = flatLayStatus === 'pending' || flatLayStatus === 'processing';
  const failed = flatLayStatus === 'failed';
  const metadata = [displayValue(item.category), item.colors[0] && displayValue(item.colors[0])]
    .filter(Boolean)
    .join(' · ');
  const tags = [
    ...item.seasons.slice(0, 1),
    ...item.occasions.slice(0, 1),
  ];

  return (
    <TouchableOpacity
      style={[styles.card, selected && styles.cardSelected]}
      activeOpacity={0.86}
      onPress={() => selecting ? onToggleSelection(item.id) : onPress(item)}
      onLongPress={() => onLongPress(item)}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${item.name}. ${metadata}${item.isFavorite ? '. Favorite' : ''}`}
      accessibilityHint={selecting ? 'Toggles selection' : 'Opens item details'}
    >
      <View style={styles.visualRegion}>
        {item.imageUri ? (
          <Image source={{ uri: item.imageUri }} style={styles.image} resizeMode="contain" />
        ) : (
          <View style={styles.imageFallback}>
            <Shirt size={42} color={wardrobePalette.subtle} strokeWidth={1.4} />
          </View>
        )}

        {item.sourceType === 'search' ? (
          <View style={styles.sourceBadge}>
            <Globe2 size={11} color={wardrobePalette.white} />
            <Text style={styles.sourceBadgeText}>Saved</Text>
          </View>
        ) : null}

        {item.isFavorite ? (
          <View style={styles.favoriteBadge} accessibilityLabel="Favorite item">
            <Heart size={14} color={wardrobePalette.ink} fill={wardrobePalette.ink} />
          </View>
        ) : null}

        {selecting ? (
          <View style={[styles.selectionCircle, selected && styles.selectionCircleSelected]}>
            {selected ? <Check size={15} color={wardrobePalette.white} strokeWidth={3} /> : null}
          </View>
        ) : null}

        {preparing ? (
          <View style={styles.stateOverlay}>
            <ActivityIndicator color={wardrobePalette.ink} />
            <Text style={styles.stateText}>Preparing</Text>
          </View>
        ) : null}

        {failed ? (
          <View style={styles.stateOverlay}>
            <AlertTriangle size={18} color={wardrobePalette.danger} />
            <Text style={styles.stateText}>Preparation failed</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={event => {
                event.stopPropagation();
                onRetryPreparation(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Retry preparing ${item.name}`}
            >
              <RotateCcw size={13} color={wardrobePalette.white} />
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <View style={styles.copyRegion}>
        {!selecting ? (
          <TouchableOpacity
            style={styles.optionsButton}
            onPress={event => {
              event.stopPropagation();
              onOptionsPress(item);
            }}
            accessibilityRole="button"
            accessibilityLabel="Open item organization options"
          >
            <MoreHorizontal size={18} color={wardrobePalette.muted} />
          </TouchableOpacity>
        ) : null}
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.metadata} numberOfLines={1}>{metadata}</Text>
        {tags.length > 0 ? (
          <View style={styles.tagRow}>
            {tags.map(tag => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{displayValue(tag)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: wardrobePalette.white,
    borderColor: wardrobePalette.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    maxWidth: '49%',
    overflow: 'hidden',
  },
  cardSelected: {
    borderColor: wardrobePalette.ink,
    borderWidth: 2,
  },
  visualRegion: {
    aspectRatio: 0.88,
    backgroundColor: wardrobePalette.surface,
    overflow: 'hidden',
    position: 'relative',
  },
  image: { height: '100%', width: '100%' },
  imageFallback: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  sourceBadge: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.inkOverlay,
    borderRadius: 10,
    flexDirection: 'row',
    gap: 3,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
    position: 'absolute',
    top: 8,
  },
  sourceBadgeText: { color: wardrobePalette.white, fontSize: 9, fontWeight: '700' },
  favoriteBadge: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.whiteOverlay,
    borderRadius: 14,
    bottom: 8,
    height: 28,
    justifyContent: 'center',
    left: 8,
    position: 'absolute',
    width: 28,
  },
  selectionCircle: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.whiteOverlayStrong,
    borderColor: wardrobePalette.borderStrong,
    borderRadius: 14,
    borderWidth: 1.5,
    height: 28,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
  },
  selectionCircleSelected: { backgroundColor: wardrobePalette.ink, borderColor: wardrobePalette.ink },
  stateOverlay: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surfaceOverlay,
    bottom: 0,
    gap: 5,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  stateText: { color: wardrobePalette.muted, fontSize: 11, fontWeight: '700' },
  retryButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: 10,
  },
  retryButtonText: { color: wardrobePalette.white, fontSize: 10, fontWeight: '800' },
  copyRegion: { minHeight: 92, paddingHorizontal: 11, paddingVertical: 10, position: 'relative' },
  optionsButton: { alignItems: 'center', height: 36, justifyContent: 'center', position: 'absolute', right: 2, top: 0, width: 36, zIndex: 2 },
  name: { color: wardrobePalette.ink, fontSize: 13, fontWeight: '700', letterSpacing: -0.2, paddingRight: 27 },
  metadata: { color: wardrobePalette.muted, fontSize: 10, marginTop: 4 },
  tagRow: { flexDirection: 'row', gap: 5, marginTop: 8 },
  tag: { backgroundColor: wardrobePalette.surfaceMuted, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { color: wardrobePalette.muted, fontSize: 8, fontWeight: '700' },
});
