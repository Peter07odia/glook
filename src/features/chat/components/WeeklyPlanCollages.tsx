import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CalendarCheck } from 'lucide-react-native';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { pinIdOf } from '../../planner/pinId';
import { WeeklyPlanData } from '../types';
import { OutfitItem } from '../../planner/types';
import { colors } from '../../../constants/colors';
import SkeletonOutfitCard from './SkeletonOutfitCard';
import { saveAllDates } from '../weeklyPlanDrafts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Weekday name of a YYYY-MM-DD key, read in local time. */
function weekdayOf(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? dateKey;
}

interface WeeklyPlanCollagesProps {
  weeklyPlanData: WeeklyPlanData;
  onEditDay: (dateKey: string) => void;
  onSaveDay: (dateKey: string) => void;
  onSaveAll: () => void;
  onSuggestionPress: (item: OutfitItem) => void;
  /**
   * When given, days with items show "Try another look". A saved day's new look
   * replaces the saved one only when the user saves it again.
   */
  onRegenerateDay?: (dateKey: string) => void;
  /**
   * The day being re-planned, if any: it shows the skeleton in place of its card,
   * and the other days' "Try another look" buttons are disabled until it finishes.
   */
  regeneratingDate?: string | null;
  /** Per-day inline note, e.g. when no other look fits. */
  dayNotes?: Record<string, string>;
  /** Kept ("Keep this piece") wardrobe ids per day. */
  pinnedItemIds?: Record<string, string[]>;
  /** When given, item tiles show a "Keep this piece" toggle. */
  onTogglePin?: (dateKey: string, itemId: string) => void;
  /** Restores the saved look of a saved day showing a "Try another look" draft. */
  onKeepSavedLook?: (dateKey: string) => void;
  /** "Add" on a day's optional layer: the layer joins that day's look. */
  onAddOptionalLayer?: (dateKey: string) => void;
}

const NO_PINS: string[] = [];

const WeeklyPlanCollages: React.FC<WeeklyPlanCollagesProps> = ({
  weeklyPlanData,
  onEditDay,
  onSaveDay,
  onSaveAll,
  onSuggestionPress,
  onRegenerateDay,
  regeneratingDate,
  dayNotes,
  pinnedItemIds,
  onTogglePin,
  onKeepSavedLook,
  onAddOptionalLayer,
}) => {
  const regenerateBusy = regeneratingDate != null;
  const sortedDateKeys = Object.keys(weeklyPlanData.outfits).sort();
  // Empty days (uniform, gaps) are never saved, so they do not count here; nor
  // does a draft over a saved day, which only its own save replaces.
  const allSaved = saveAllDates(weeklyPlanData).length === 0;
  const draftsOverSaved = Object.keys(weeklyPlanData.savedOutfits ?? {}).length > 0;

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
            {allSaved ? (draftsOverSaved ? 'Other days saved' : 'All days saved') : 'Save all days to planner'}
          </Text>
        </TouchableOpacity>
      </View>
      {sortedDateKeys.map(dateKey => {
        const outfit = weeklyPlanData.outfits[dateKey];
        const isSaved = !!weeklyPlanData.savedDays[dateKey];

        if (regeneratingDate === dateKey) {
          return <SkeletonOutfitCard key={dateKey} />;
        }
        const note = dayNotes?.[dateKey];
        // Uniform and gap days have no items: there is no look to swap.
        const showRegenerate = Boolean(onRegenerateDay) && outfit.items.length > 0;

        return (
          <View key={dateKey}>
            <OutfitCollage
              outfit={outfit}
              dateLabel={dateKey}
              compact
              whiteBackground
              onCollagePress={() => onEditDay(dateKey)}
              onSave={outfit.items.length > 0 ? () => onSaveDay(dateKey) : undefined}
              onSuggestionPress={onSuggestionPress}
              isSaved={isSaved}
              pinnedItemIds={pinnedItemIds?.[dateKey] ?? NO_PINS}
              onTogglePin={onTogglePin
                ? (item) => onTogglePin(dateKey, pinIdOf(item))
                : undefined}
              onAddOptionalLayer={onAddOptionalLayer ? () => onAddOptionalLayer(dateKey) : undefined}
            />
            {note ? <Text style={styles.noteText}>{note}</Text> : null}
            {onKeepSavedLook && weeklyPlanData.savedOutfits?.[dateKey] ? (
              <TouchableOpacity
                style={styles.regenerateButton}
                onPress={() => onKeepSavedLook(dateKey)}
                accessibilityRole="button"
                accessibilityLabel={`Keep saved look for ${weekdayOf(dateKey)}`}
                activeOpacity={0.7}
              >
                <Text style={styles.regenerateText}>Keep saved look</Text>
              </TouchableOpacity>
            ) : null}
            {showRegenerate ? (
              <TouchableOpacity
                style={[styles.regenerateButton, regenerateBusy && styles.regenerateButtonDisabled]}
                onPress={() => { if (!regenerateBusy) onRegenerateDay?.(dateKey); }}
                disabled={regenerateBusy}
                accessibilityRole="button"
                accessibilityState={{ disabled: regenerateBusy }}
                accessibilityLabel={`Try another look for ${weekdayOf(dateKey)}`}
                activeOpacity={0.7}
              >
                <Text style={styles.regenerateText}>Try another look</Text>
              </TouchableOpacity>
            ) : null}
          </View>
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
  // Matches OutfitCollage's rationaleText so the note reads like the card's own copy.
  noteText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
    fontStyle: 'italic',
    paddingHorizontal: 18,
    marginTop: 6,
  },
  regenerateButton: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 18,
  },
  regenerateButtonDisabled: {
    opacity: 0.4,
  },
  regenerateText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});
