import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { buildCalendarMatrix, CalendarDayEntry } from '../calendarUtils';
import { PlannerDaySummary } from '../types';
import { colors } from '../../../constants/colors';

interface MonthCalendarProps {
  disablePlannedDates?: boolean;
  visibleMonth: string;
  selectedDate: string;
  summaries: Record<string, PlannerDaySummary>;
  onSelectDate: (dateKey: string, meta: CalendarDayEntry) => void;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Midnight today for date comparisons */
const getToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export const MonthCalendar: React.FC<MonthCalendarProps> = ({
  disablePlannedDates = false,
  visibleMonth,
  selectedDate,
  summaries,
  onSelectDate
}) => {
  const weeks = buildCalendarMatrix(visibleMonth);
  const today = useMemo(() => getToday(), []);

  const renderStatusDot = (dateKey: string) => {
    if (!dateKey) return null;
    const summary = summaries[dateKey];
    if (!summary || summary.status !== 'planned') return null;
    return <View style={[styles.statusDot, { backgroundColor: '#4CAF50' }]} />;
  };

  return (
    <View style={styles.container}>
      <View style={styles.weekdayRow}>
        {WEEKDAY_LABELS.map((label, index) => (
          <Text key={`${label}-${index}`} style={styles.weekdayLabel}>{label}</Text>
        ))}
      </View>
      {weeks.map((week, index) => (
        <View key={`week-${index}`} style={styles.weekRow}>
          {week.map(day => {
            if (day.isPlaceholder || !day.date || !day.dateKey) {
              return <View key={day.dateKey ?? Math.random().toString()} style={[styles.dayButton, styles.dayPlaceholder]} />;
            }

            const isSelected = day.dateKey === selectedDate;
            const isPast = day.date < today && !day.isToday;
            const hasPlannedOutfit = summaries[day.dateKey]?.status === 'planned';
            // Past dates without a planned outfit are faded and non-interactive
            const isFaded = disablePlannedDates ? isPast || hasPlannedOutfit : isPast && !hasPlannedOutfit;

            const dayStyles = [
              styles.dayButton,
              !day.isCurrentMonth && styles.dayOutside,
              isSelected && styles.daySelected,
              isFaded && styles.dayFaded
            ];

            return (
              <TouchableOpacity
                key={day.dateKey}
                style={dayStyles}
                accessibilityRole="button"
                accessibilityLabel={`${day.dateKey}${hasPlannedOutfit ? ", already planned" : ""}`}
                accessibilityState={{ disabled: isFaded, selected: isSelected }}
                onPress={() => { if (!isFaded) onSelectDate(day.dateKey as string, day); }}
                disabled={isFaded}
                activeOpacity={isFaded ? 1 : 0.7}
              >
                <Text style={[
                  styles.dayLabel,
                  !day.isCurrentMonth && styles.dayLabelOutside,
                  isSelected && styles.dayLabelSelected,
                  isFaded && styles.dayLabelFaded
                ]}>
                  {day.date.getDate()}
                </Text>
                {day.isToday && <View style={styles.todayIndicator} />}
                {renderStatusDot(day.dateKey)}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 12
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary
  },
  weekRow: {
    flexDirection: 'row'
  },
  dayButton: {
    flex: 1,
    aspectRatio: 1,
    margin: 2,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.off,
    position: 'relative'
  },
  dayPlaceholder: {
    backgroundColor: 'transparent'
  },
  daySelected: {
    backgroundColor: 'rgba(121, 40, 202, 0.15)',
    borderWidth: 1,
    borderColor: colors.primary
  },
  dayOutside: {
    opacity: 0.4
  },
  dayFaded: {
    opacity: 0.3,
    backgroundColor: 'rgba(0,0,0,0.02)'
  },
  dayLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  dayLabelOutside: {
    color: colors.text.secondary
  },
  dayLabelSelected: {
    color: colors.primary
  },
  dayLabelFaded: {
    color: colors.text.secondary
  },
  todayIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    position: 'absolute',
    top: 6,
    right: 6
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    position: 'absolute',
    bottom: 6
  }
});
