import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CalendarCheck } from 'lucide-react-native';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { WeeklyPlanData } from '../types';
import { OutfitItem } from '../../planner/types';
import { colors } from '../../../constants/colors';

interface WeeklyPlanCollagesProps {
  weeklyPlanData: WeeklyPlanData;
  onEditDay: (dateKey: string) => void;
  onSaveDay: (dateKey: string) => void;
  onSaveAll: () => void;
  onSuggestionPress: (item: OutfitItem) => void;
}

const WeeklyPlanCollages: React.FC<WeeklyPlanCollagesProps> = ({
  weeklyPlanData,
  onEditDay,
  onSaveDay,
  onSaveAll,
  onSuggestionPress,
}) => {
  const sortedDateKeys = Object.keys(weeklyPlanData.outfits).sort();
  const allSaved = sortedDateKeys.every(dk => weeklyPlanData.savedDays[dk]);

  return (
    <View style={styles.container}>
      <View style={styles.saveAllRow}>
        <TouchableOpacity
          style={[styles.saveAllButton, allSaved && styles.saveAllButtonDone]}
          onPress={onSaveAll}
          disabled={allSaved}
          activeOpacity={0.8}
        >
          <CalendarCheck size={15} color={allSaved ? '#4CAF50' : '#fff'} />
          <Text style={[styles.saveAllText, allSaved && styles.saveAllTextDone]}>
            {allSaved ? 'All days saved' : 'Save all days to planner'}
          </Text>
        </TouchableOpacity>
      </View>
      {sortedDateKeys.map(dateKey => {
        const outfit = weeklyPlanData.outfits[dateKey];
        const isSaved = !!weeklyPlanData.savedDays[dateKey];

        return (
          <OutfitCollage
            key={dateKey}
            outfit={outfit}
            dateLabel={dateKey}
            compact
            whiteBackground
            onCollagePress={() => onEditDay(dateKey)}
            onSave={() => onSaveDay(dateKey)}
            onSuggestionPress={onSuggestionPress}
            isSaved={isSaved}
          />
        );
      })}
    </View>
  );
};

export default WeeklyPlanCollages;

const styles = StyleSheet.create({
  container: {
    gap: 12,
    marginTop: 8,
  },
  saveAllRow: {
    paddingHorizontal: 16,
  },
  saveAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 10,
  },
  saveAllButtonDone: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  saveAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  saveAllTextDone: {
    color: '#4CAF50',
  },
});
