import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Shirt, ShoppingBag } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { ItemChip, ChipSource } from './itemChipParser';

interface TappableItemChipProps {
  chip: ItemChip;
  onPress: (chip: ItemChip) => void;
}

const CHIP_COLORS: Record<ChipSource, { bg: string; border: string; icon: string }> = {
  wardrobe: {
    bg: 'rgba(99, 102, 241, 0.08)',
    border: 'rgba(99, 102, 241, 0.25)',
    icon: '#6366f1'
  },
  suggestion: {
    bg: 'rgba(16, 185, 129, 0.08)',
    border: 'rgba(16, 185, 129, 0.25)',
    icon: '#10b981'
  }
};

const TappableItemChip: React.FC<TappableItemChipProps> = ({ chip, onPress }) => {
  const palette = CHIP_COLORS[chip.source];
  const Icon = chip.source === 'wardrobe' ? Shirt : ShoppingBag;

  return (
    <TouchableOpacity
      style={[styles.chip, { backgroundColor: palette.bg, borderColor: palette.border }]}
      onPress={() => onPress(chip)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${chip.source === 'wardrobe' ? 'Wardrobe item' : 'Search for'}: ${chip.name}`}
    >
      <Icon size={12} color={palette.icon} />
      <Text style={[styles.chipText, { color: palette.icon }]} numberOfLines={1}>
        {chip.name}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    maxWidth: 200,
  }
});

export default TappableItemChip;
