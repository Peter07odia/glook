import React, { useCallback, useMemo, useEffect, useState } from 'react';
import { Modal, View, StyleSheet, ScrollView, Text } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlannerStore, plannerDateUtils } from '../../lib/store/plannerStore';
import { colors } from '../../constants/colors';
import { PlannerSlotItem, PlannerSlotKey } from './types';
import { outfitsData } from '../../lib/outfitData';
import { PlannerHeader } from './components/PlannerHeader';
import { MonthCalendar } from './components/MonthCalendar';
import { OutfitBoard } from './components/OutfitBoard';
import WardrobeSlotPicker from '../../components/planner/WardrobeSlotPicker';
import { CalendarDayEntry } from './calendarUtils';

const formatReadableDate = (dateKey: string) => {
  const date = plannerDateUtils.parseDateKey(dateKey);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });
};

const PlannerSheet = () => {
  const insets = useSafeAreaInsets();

  const {
    isOpen,
    selectedDate,
    visibleMonth,
    days,
    summaries,
    closePlanner,
    setSelectedDate,
    setVisibleMonth,
    goToNextMonth,
    goToPreviousMonth,
    goToToday,
    setSlotForDate
  } = usePlannerStore();

  const [hasSelectedDate, setHasSelectedDate] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerSlot, setPickerSlot] = useState<PlannerSlotKey>('top');

  useEffect(() => {
    if (isOpen) {
      const now = new Date();
      const todayKey = plannerDateUtils.formatDateKey(now);
      setSelectedDate(todayKey);
      setVisibleMonth(plannerDateUtils.formatMonthKey(now));
      setHasSelectedDate(true);
    } else {
      setHasSelectedDate(false);
    }
  }, [isOpen, setSelectedDate, setVisibleMonth]);

  const selectedDay = days[selectedDate] || { date: selectedDate, slots: {} };

  const dateLabel = useMemo(() => formatReadableDate(selectedDate), [selectedDate]);

  const handleSelectDate = useCallback((dateKey: string, meta: CalendarDayEntry) => {
    if (meta.isPlaceholder || !meta.date) return;
    setSelectedDate(dateKey);
    if (!meta.isCurrentMonth) {
      setVisibleMonth(plannerDateUtils.formatMonthKey(meta.date));
    }
    setHasSelectedDate(true);
  }, [setSelectedDate, setVisibleMonth]);

  const handleSlotPress = useCallback((slot: PlannerSlotKey) => {
    setPickerSlot(slot);
    setPickerVisible(true);
  }, []);

  const handleSelectWardrobeItem = useCallback((item: PlannerSlotItem) => {
    setSlotForDate(selectedDate, pickerSlot, item);
    setPickerVisible(false);
  }, [pickerSlot, selectedDate, setSlotForDate]);

  const handleGoToToday = useCallback(() => {
    goToToday();
    setHasSelectedDate(true);
  }, [goToToday]);

  return (
    <Modal visible={isOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={closePlanner}>
      <SafeAreaView
        style={[styles.container, { paddingTop: Math.max(insets.top, 12) }]}
        edges={['left', 'right']}
      >
        <PlannerHeader
          monthLabel={plannerDateUtils.parseDateKey(visibleMonth).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          onClose={closePlanner}
          onPrevMonth={goToPreviousMonth}
          onNextMonth={goToNextMonth}
          onToday={handleGoToToday}
        />
        <ScrollView
          style={styles.scrollContainer}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <MonthCalendar
            visibleMonth={visibleMonth}
            selectedDate={selectedDate}
            summaries={summaries}
            onSelectDate={handleSelectDate}
          />
          <View style={styles.divider} />
          {hasSelectedDate ? (
            <OutfitBoard dateLabel={dateLabel} slots={selectedDay.slots} onSlotPress={handleSlotPress} />
          ) : (
            <View style={styles.placeholderBox}>
              <Text style={styles.placeholderTitle}>Pick a day to plan</Text>
              <Text style={styles.placeholderCopy}>Tap any date to start building an outfit lineup.</Text>
            </View>
          )}
        </ScrollView>
        {pickerVisible && (
          <WardrobeSlotPicker
            items={outfitsData.map(outfit => ({
              id: String(outfit.id),
              name: outfit.title,
              image: outfit.image,
              source: 'wardrobe'
            }))}
            selectedSlot={pickerSlot}
            onSelect={handleSelectWardrobeItem}
            onClose={() => setPickerVisible(false)}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff'
  },
  scrollContainer: {
    flex: 1
  },
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 24
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginHorizontal: 16,
    marginBottom: 12
  },
  placeholderBox: {
    marginHorizontal: 16,
    padding: 20,
    borderRadius: 18,
    backgroundColor: 'rgba(121, 40, 202, 0.05)'
  },
  placeholderTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary
  },
  placeholderCopy: {
    marginTop: 6,
    fontSize: 14,
    color: colors.text.secondary
  }
});

export default PlannerSheet;
