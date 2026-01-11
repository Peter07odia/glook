import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet, ScrollView, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { PLANNER_SLOT_ORDER, PlannerSlotItem, PlannerSlotKey } from '../types';
import { colors } from '../../../constants/colors';

interface OutfitBoardProps {
  dateLabel: string;
  slots: Partial<Record<PlannerSlotKey, PlannerSlotItem>>;
  onSlotPress: (slot: PlannerSlotKey) => void;
}

const SLOT_LABELS: Record<PlannerSlotKey, string> = {
  top: 'Top',
  bottom: 'Bottom',
  outerwear: 'Outerwear',
  dress: 'Dress',
  shoes: 'Shoes',
  bag: 'Bag',
  accessories: 'Accessories',
  wildcard: 'Wildcard'
};

const CARD_HEIGHT = 320;

export const OutfitBoard: React.FC<OutfitBoardProps> = ({ dateLabel, slots, onSlotPress }) => {
  const [slideWidth, setSlideWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!slideWidth) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / slideWidth);
    if (nextIndex !== activeIndex) {
      setActiveIndex(Math.min(Math.max(nextIndex, 0), PLANNER_SLOT_ORDER.length - 1));
    }
  }, [slideWidth, activeIndex]);

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{dateLabel}</Text>
      <View style={styles.carouselWrapper} onLayout={event => setSlideWidth(event.nativeEvent.layout.width)}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carouselContent}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          snapToInterval={slideWidth || undefined}
          decelerationRate="fast"
        >
          {PLANNER_SLOT_ORDER.map(slotKey => {
            const slot = slots[slotKey];
            return (
              <TouchableOpacity
                key={slotKey}
                style={[
                  styles.card,
                  slideWidth ? { width: slideWidth - 20 } : undefined,
                  slot && styles.cardFilled
                ]}
                onPress={() => onSlotPress(slotKey)}
                activeOpacity={0.9}
              >
                {slot?.image ? (
                  <Image source={{ uri: slot.image }} style={styles.thumbnail} />
                ) : (
                  <View style={styles.thumbnailPlaceholder} />
                )}
                <Text style={styles.slotLabel}>{SLOT_LABELS[slotKey]}</Text>
                <Text style={styles.slotValue} numberOfLines={2}>
                  {slot ? slot.name : 'Add from wardrobe'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <View style={styles.pagerDots}>
          {PLANNER_SLOT_ORDER.map((slotKey, index) => (
            <View
              key={`dot-${slotKey}`}
              style={[styles.pagerDot, index === activeIndex && styles.pagerDotActive]}
            />
          ))}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 12
  },
  carouselWrapper: {
    width: '100%',
    minHeight: CARD_HEIGHT + 24
  },
  carouselContent: {
    alignItems: 'stretch',
    paddingHorizontal: 10
  },
  card: {
    borderRadius: 16,
    backgroundColor: colors.background.off,
    padding: 20,
    marginRight: 12,
    minHeight: CARD_HEIGHT,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 3
  },
  cardFilled: {
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.3)'
  },
  thumbnail: {
    width: '100%',
    height: CARD_HEIGHT * 0.55,
    borderRadius: 12
  },
  thumbnailPlaceholder: {
    width: '100%',
    height: CARD_HEIGHT * 0.55,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)'
  },
  slotLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
    marginTop: 10
  },
  slotValue: {
    fontSize: 14,
    color: colors.text.primary,
    fontWeight: '500',
    marginTop: 2
  },
  pagerDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
    gap: 6
  },
  pagerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.15)'
  },
  pagerDotActive: {
    backgroundColor: colors.primary,
    width: 24
  }
});
