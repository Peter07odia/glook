import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { buildCalendarMatrix, CalendarDayEntry } from '../calendarUtils';
import { PlannerDaySummary } from '../types';
import { colors } from '../../../constants/colors';

interface MonthCalendarProps {
  visibleMonth: string;
  selectedDate: string;
  summaries: Record<string, PlannerDaySummary>;
  onSelectDate: (dateKey: string, meta: CalendarDayEntry) => void;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const MonthCalendar: React.FC<MonthCalendarProps> = ({
  visibleMonth,
  selectedDate,
  summaries,
  onSelectDate
}) => {
  const weeks = buildCalendarMatrix(visibleMonth);

  const renderStatusDot = (dateKey: string) => {
    if (!dateKey) return null;
    const summary = summaries[dateKey];
    if (!summary) return null;
    let dotColor = 'transparent';
    if (summary.status === 'ready') dotColor = '#4CAF50';
    if (summary.status === 'partial') dotColor = '#F39C12';
    if (summary.status === 'empty') dotColor = 'rgba(0,0,0,0.15)';

    return <View style={[styles.statusDot, { backgroundColor: dotColor }]} />;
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
            const dayStyles = [
              styles.dayButton,
              !day.isCurrentMonth && styles.dayOutside,
              isSelected && styles.daySelected
            ];
            return (
              <TouchableOpacity
                key={day.dateKey}
                style={dayStyles}
                onPress={() => onSelectDate(day.dateKey as string, day)}
              >
                <Text style={[styles.dayLabel, !day.isCurrentMonth && styles.dayLabelOutside, isSelected && styles.dayLabelSelected]}>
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
