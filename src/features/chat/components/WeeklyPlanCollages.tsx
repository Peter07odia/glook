import React from 'react';
import { View, StyleSheet } from 'react-native';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { WeeklyPlanData } from '../types';
import { OutfitItem } from '../../planner/types';

interface WeeklyPlanCollagesProps {
  weeklyPlanData: WeeklyPlanData;
  onEditDay: (dateKey: string) => void;
  onSaveDay: (dateKey: string) => void;
  onSuggestionPress: (item: OutfitItem) => void;
}

const WeeklyPlanCollages: React.FC<WeeklyPlanCollagesProps> = ({
  weeklyPlanData,
  onEditDay,
  onSaveDay,
}) => {
  const sortedDateKeys = Object.keys(weeklyPlanData.outfits).sort();

  return (
    <View style={styles.container}>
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
});
