import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { X, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { plannerDateUtils, usePlannerStore } from '../../../lib/store/plannerStore';
import { MonthCalendar } from '../../planner/components/MonthCalendar';
import { PlannerDaySummary } from '../../planner/types';

interface SaveDateSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (dateKey: string) => void;
}

const currentMonth = () => {
  const now = new Date();
  return plannerDateUtils.formatDateKey(new Date(now.getFullYear(), now.getMonth(), 1));
};

const SaveDateSheet: React.FC<SaveDateSheetProps> = ({ visible, onClose, onSelect }) => {
  const [month, setMonth] = useState(currentMonth);
  const days = usePlannerStore(state => state.days);
  const isHydrating = usePlannerStore(state => state.isHydrating);
  useEffect(() => { if (visible) setMonth(currentMonth()); }, [visible]);
  const summaries = useMemo(() => Object.fromEntries(Object.entries(days).map(([date, day]) => [date, {
    date, status: day.outfit?.items.length ? 'planned' : 'empty', itemCount: day.outfit?.items.length ?? 0,
  }])) as Record<string, PlannerDaySummary>, [days]);
  const moveMonth = (offset: number) => setMonth(value => {
    const date = plannerDateUtils.parseDateKey(value);
    date.setMonth(date.getMonth() + offset, 1);
    return plannerDateUtils.formatDateKey(date);
  });
  const selectDate = (date: string) => {
    // Read current state again in case a day was filled while this sheet was open.
    const state = usePlannerStore.getState();
    if (state.isHydrating || state.days[date]?.outfit?.items.length
      || date < plannerDateUtils.formatDateKey(new Date())) return;
    onSelect(date);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Save to which day?</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close date picker" style={styles.control}>
              <X size={22} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          <ScrollView>
            <Text style={styles.hint}>Choose any upcoming date. Days with a green dot already have an outfit and are unavailable.</Text>
            <View style={styles.header}>
              <TouchableOpacity onPress={() => moveMonth(-1)} disabled={month <= currentMonth()} accessibilityRole="button" accessibilityLabel="Previous month" style={[styles.control, month <= currentMonth() && styles.disabled]}>
                <ChevronLeft size={22} color={colors.text.primary} />
              </TouchableOpacity>
              <Text style={styles.month}>{plannerDateUtils.parseDateKey(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
              <TouchableOpacity onPress={() => moveMonth(1)} accessibilityRole="button" accessibilityLabel="Next month" style={styles.control}>
                <ChevronRight size={22} color={colors.text.primary} />
              </TouchableOpacity>
            </View>
            {isHydrating ? <Text style={styles.hint}>Loading planned dates…</Text> : (
              <MonthCalendar visibleMonth={month} selectedDate="" summaries={summaries} disablePlannedDates onSelectDate={selectDate} />
            )}
            <TouchableOpacity onPress={() => setMonth(currentMonth())} accessibilityRole="button" style={styles.control}>
              <Text style={styles.today}>Back to this month</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
export default SaveDateSheet;

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.text.primary },
  month: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '600', color: colors.text.primary },
  hint: { fontSize: 14, lineHeight: 21, color: colors.text.secondary, marginBottom: 16 },
  control: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
  today: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
});
