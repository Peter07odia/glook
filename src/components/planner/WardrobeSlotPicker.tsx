import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, FlatList } from 'react-native';
import { colors } from '../../constants/colors';
import { PlannerSlotItem, PlannerSlotKey } from '../../features/planner/types';

interface WardrobeSlotPickerProps {
  items: PlannerSlotItem[];
  selectedSlot: PlannerSlotKey;
  onSelect: (item: PlannerSlotItem) => void;
  onClose: () => void;
}

const WardrobeSlotPicker: React.FC<WardrobeSlotPickerProps> = ({ items, selectedSlot, onSelect, onClose }) => {
  const renderItem = ({ item }: { item: PlannerSlotItem }) => (
    <TouchableOpacity style={styles.card} onPress={() => onSelect(item)}>
      {item.image ? <Image source={{ uri: item.image }} style={styles.image} /> : <View style={styles.placeholderImage} />}
      <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Select {selectedSlot}</Text>
      {items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No {selectedSlot} items yet</Text>
          <Text style={styles.emptySubtitle}>Save items to your wardrobe from search or chat to see them here.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          renderItem={renderItem}
          keyExtractor={item => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
        />
      )}
      <TouchableOpacity style={styles.closeButton} onPress={onClose}>
        <Text style={styles.closeButtonText}>Close</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
    color: colors.text.primary
  },
  row: {
    justifyContent: 'space-between',
    marginBottom: 12
  },
  card: {
    width: '48%',
    borderRadius: 16,
    backgroundColor: colors.background.off,
    padding: 12,
    alignItems: 'center'
  },
  image: {
    width: 90,
    height: 90,
    borderRadius: 12
  },
  placeholderImage: {
    width: 90,
    height: 90,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.1)'
  },
  name: {
    marginTop: 8,
    fontSize: 14,
    textAlign: 'center',
    color: colors.text.primary
  },
  emptyState: {
    paddingVertical: 32,
    alignItems: 'center'
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary
  },
  emptySubtitle: {
    marginTop: 6,
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    paddingHorizontal: 20
  },
  closeButton: {
    marginTop: 12,
    padding: 14,
    borderRadius: 20,
    alignItems: 'center',
    backgroundColor: colors.primary
  },
  closeButtonText: {
    color: '#fff',
    fontWeight: '600'
  }
});

export default WardrobeSlotPicker;
