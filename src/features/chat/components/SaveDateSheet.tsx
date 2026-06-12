import React, { useMemo } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { X, Calendar } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { plannerDateUtils } from '../../../lib/store/plannerStore';

interface SaveDateSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (dateKey: string) => void;
}

interface DayOption {
  dateKey: string;
  label: string;
  sublabel: string;
}

const SaveDateSheet: React.FC<SaveDateSheetProps> = ({ visible, onClose, onSelect }) => {
  const options = useMemo<DayOption[]>(() => {
    const today = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      const dateKey = plannerDateUtils.formatDateKey(date);
      const label =
        i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
        : date.toLocaleDateString(undefined, { weekday: 'long' });
      const sublabel = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return { dateKey, label, sublabel };
    });
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Calendar size={18} color={colors.text.primary} />
            <Text style={styles.title}>Save to which day?</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <X size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          {options.map(option => (
            <TouchableOpacity
              key={option.dateKey}
              style={styles.row}
              onPress={() => onSelect(option.dateKey)}
              activeOpacity={0.7}
            >
              <Text style={styles.rowLabel}>{option.label}</Text>
              <Text style={styles.rowSublabel}>{option.sublabel}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
};

export default SaveDateSheet;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#f0f0f0',
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
  },
  rowSublabel: {
    fontSize: 13,
    color: colors.text.secondary,
  },
});
