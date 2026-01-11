import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ArrowLeft, ArrowRight, X } from 'lucide-react-native';
import { colors } from '../../../constants/colors';

interface PlannerHeaderProps {
  monthLabel: string;
  onClose: () => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
}

export const PlannerHeader: React.FC<PlannerHeaderProps> = ({
  monthLabel,
  onClose,
  onPrevMonth,
  onNextMonth,
  onToday
}) => {
  return (
    <View style={styles.container}>
      <View style={styles.leftGroup}>
        <Text style={styles.title}>Outfit planner</Text>
        <View style={styles.monthRow}>
          <TouchableOpacity style={styles.iconButton} onPress={onPrevMonth}>
            <ArrowLeft size={18} color={colors.text.primary} />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>{monthLabel}</Text>
          <TouchableOpacity style={styles.iconButton} onPress={onNextMonth}>
            <ArrowRight size={18} color={colors.text.primary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.todayButton} onPress={onToday}>
            <Text style={styles.todayText}>Today</Text>
          </TouchableOpacity>
        </View>
      </View>
      <TouchableOpacity style={styles.closeButton} onPress={onClose}>
        <X size={20} color={colors.text.primary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12
  },
  leftGroup: {
    flex: 1
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginHorizontal: 12
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.off,
    marginRight: 6
  },
  todayButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
    borderRadius: 16,
    marginLeft: 4
  },
  todayText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.off
  }
});
