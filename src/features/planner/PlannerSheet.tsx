import React, { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { Modal, View, StyleSheet, ScrollView, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trash2 } from 'lucide-react-native';

import { usePlannerStore, plannerDateUtils } from '../../lib/store/plannerStore';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../constants/colors';
import { PlannerHeader } from './components/PlannerHeader';
import { MonthCalendar } from './components/MonthCalendar';
import { OutfitCollage } from './components/OutfitCollage';
import { CalendarDayEntry } from './calendarUtils';
import { enrichOutfitItems } from '../chat/enrichPlanItems';
import { searchItemToWardrobeService, SavedWardrobeItem } from '../../services/searchItemToWardrobeService';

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
  const { user } = useAuth();

  const {
    isOpen,
    selectedDate,
    visibleMonth,
    days,
    summaries,
    closePlanner,
    setSelectedDate,
    setVisibleMonth,
    setOutfitForDate,
    goToNextMonth,
    goToPreviousMonth,
    goToToday,
    clearDay
  } = usePlannerStore();

  const [hasSelectedDate, setHasSelectedDate] = useState(false);
  const [wardrobeItems, setWardrobeItems] = useState<SavedWardrobeItem[]>([]);
  const enrichedDates = useRef<Set<string>>(new Set());

  // Fetch wardrobe items once when planner opens
  useEffect(() => {
    if (isOpen && user?.id) {
      searchItemToWardrobeService.getWardrobeItems(user.id)
        .then(items => setWardrobeItems(items))
        .catch(() => { /* non-critical */ });
    }
    if (!isOpen) {
      setWardrobeItems([]);
      enrichedDates.current.clear();
    }
  }, [isOpen, user?.id]);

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

  const selectedDay = days[selectedDate];
  const rawOutfit = selectedDay?.outfit;

  // Retroactively enrich outfit items that lack images
  useEffect(() => {
    if (!rawOutfit || wardrobeItems.length === 0) return;
    if (enrichedDates.current.has(selectedDate)) return;

    const hasUnenrichedWardrobeItems = rawOutfit.items.some(
      item => item.source === 'wardrobe' && !item.image
    );
    if (!hasUnenrichedWardrobeItems) return;

    enrichedDates.current.add(selectedDate);
    const enrichedItems = enrichOutfitItems(rawOutfit.items, wardrobeItems);
    setOutfitForDate(selectedDate, { ...rawOutfit, items: enrichedItems });
  }, [rawOutfit, selectedDate, wardrobeItems, setOutfitForDate]);

  const selectedOutfit = days[selectedDate]?.outfit;
  const dateLabel = useMemo(() => formatReadableDate(selectedDate), [selectedDate]);

  const handleSelectDate = useCallback((dateKey: string, meta: CalendarDayEntry) => {
    if (meta.isPlaceholder || !meta.date) return;
    setSelectedDate(dateKey);
    if (!meta.isCurrentMonth) {
      setVisibleMonth(plannerDateUtils.formatMonthKey(meta.date));
    }
    setHasSelectedDate(true);
  }, [setSelectedDate, setVisibleMonth]);

  const handleGoToToday = useCallback(() => {
    goToToday();
    setHasSelectedDate(true);
  }, [goToToday]);

  const handleClearDay = useCallback(() => {
    clearDay(selectedDate);
  }, [clearDay, selectedDate]);

  // Count how many days this week have planned outfits
  const plannedCount = useMemo(() => {
    return Object.values(summaries).filter(s => s.status === 'planned').length;
  }, [summaries]);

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

          {plannedCount > 0 && (
            <Text style={styles.plannedBadge}>
              {plannedCount} day{plannedCount !== 1 ? 's' : ''} planned
            </Text>
          )}

          <View style={styles.divider} />

          {hasSelectedDate ? (
            selectedOutfit ? (
              <View>
                <OutfitCollage outfit={selectedOutfit} dateLabel={dateLabel} />
                <TouchableOpacity style={styles.clearButton} onPress={handleClearDay}>
                  <Trash2 size={16} color={colors.text.secondary} />
                  <Text style={styles.clearButtonText}>Remove outfit</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyDateBox}>
                <Text style={styles.emptyDateTitle}>{dateLabel}</Text>
                <Text style={styles.emptyDateCopy}>
                  No outfit planned yet. Use "Plan my weekly fits" in chat with Gem to curate outfits for the week.
                </Text>
              </View>
            )
          ) : (
            <View style={styles.placeholderBox}>
              <Text style={styles.placeholderTitle}>Pick a day to view</Text>
              <Text style={styles.placeholderCopy}>Tap any date to see planned outfits.</Text>
            </View>
          )}
        </ScrollView>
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
    paddingBottom: 40
  },
  plannedBadge: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4CAF50',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 8
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginHorizontal: 16,
    marginBottom: 16
  },
  emptyDateBox: {
    marginHorizontal: 16,
    padding: 24,
    borderRadius: 20,
    backgroundColor: 'rgba(121, 40, 202, 0.04)',
    alignItems: 'center'
  },
  emptyDateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 8
  },
  emptyDateCopy: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 20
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
  },
  clearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10
  },
  clearButtonText: {
    fontSize: 13,
    color: colors.text.secondary
  }
});

export default PlannerSheet;
