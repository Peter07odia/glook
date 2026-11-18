import React, { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, View, StyleSheet, ScrollView, Text, TouchableOpacity, Switch } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react-native';

import { usePlannerStore, plannerDateUtils } from '../../lib/store/plannerStore';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../constants/colors';
import { PlannerHeader } from './components/PlannerHeader';
import { MonthCalendar } from './components/MonthCalendar';
import { OutfitCollage } from './components/OutfitCollage';
import { CalendarDayEntry } from './calendarUtils';
import { countPlannedInMonth } from './plannedCount';
import { DayLookActions, EmptyDayPlanner } from './components/DayPlanActions';
import { buildPlanThisDayInput } from './planThisDay';
import { pinIdOf } from './pinId';
import { addOptionalLayer } from './optionalLayer';
import { createRunGuard } from './runGuard';
import { loadPlannerBase } from '../stylist/loadPlannerBase';
import { NO_OTHER_LOOK_RATIONALE } from '../stylist/engine/planWeek';
import { structuredWeeklyPlannerService } from '../../services/structuredWeeklyPlannerService';
import { buildDailyWeatherSnapshot } from '../../services/widgetWeather';
import { enrichOutfitItems } from '../chat/enrichPlanItems';
import { searchItemToWardrobeService, SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import { plannedOutfitService, type WidgetTryOnJobState } from '../../services/plannedOutfitService';
import { widgetAutomationService } from '../../services/widgetAutomationService';
import { resolveWidgetTryOnForSave } from '../../services/dailyFitIntro';
import OutfitEditModal from '../chat/components/OutfitEditModal';
import EdgeSwipeBack from '../../components/navigation/EdgeSwipeBack';
import { confirmDiscardChanges } from '../../components/navigation/confirmDiscardChanges';
import { validateOutfit } from '../chat/outfitValidator';
import type { OutfitItem, PlannedOutfit, WornStatus } from './types';
import { shouldAskWear, withoutWearAnswer } from './wearPrompt';
import { selectWidgetTryOnItems } from '../../services/widgetTryOnSelection';
import { useUserStore } from '../../lib/store/userStore';
import { haptics } from '../../lib/haptics';
import { buildPersonalizationProfile } from '../../lib/personalization';
import {
  describeWidgetTryOnSelectionIssue,
  resolveWidgetTryOnGuidance,
  type WidgetTryOnFixAction,
} from '../../services/widgetTryOnMessages';

const formatReadableDate = (dateKey: string) => {
  const date = plannerDateUtils.parseDateKey(dateKey);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });
};

const WEAR_OPTIONS: { status: WornStatus; label: string }[] = [
  { status: 'worn', label: 'Wore it' },
  { status: 'changed', label: 'Wore something else' },
  { status: 'skipped', label: 'Skipped' },
];

const WIDGET_FIX_LABELS: Record<Exclude<WidgetTryOnFixAction, 'update'>, string> = {
  enable: 'Turn on widget try-on',
  edit: 'Edit outfit',
  avatar: 'Open Try On',
};

const PlannerSheet = () => {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const onboardingProfile = useUserStore(state => state.user);
  const searchGenderToken = useMemo(
    () => buildPersonalizationProfile(onboardingProfile).queryGenderToken,
    [onboardingProfile],
  );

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
    clearDay,
    setWornStatus,
    refreshFromCloud,
    requestDayPlan,
    widgetFixDate
  } = usePlannerStore();
  const navigation = useNavigation<any>();

  const [hasSelectedDate, setHasSelectedDate] = useState(false);
  const [wardrobeItems, setWardrobeItems] = useState<SavedWardrobeItem[]>([]);
  const [widgetAutomationEnabled, setWidgetAutomationEnabled] = useState(false);
  const [selectedWidgetTryOnEnabled, setSelectedWidgetTryOnEnabled] = useState(false);
  const [widgetToggleBusy, setWidgetToggleBusy] = useState(false);
  const [widgetTryOnState, setWidgetTryOnState] = useState<WidgetTryOnJobState>({
    status: null,
    errorCode: null,
    errorMessage: null,
  });
  const [isEditingOutfit, setIsEditingOutfit] = useState(false);
  const enrichedDates = useRef<Set<string>>(new Set());
  // "Plan this day" / "Try another look": unsaved drafts, the date being planned,
  // the last gap rationale or error, and kept ("Keep this piece") ids, all per date.
  const [draftByDate, setDraftByDate] = useState<Record<string, PlannedOutfit>>({});
  const [planningDate, setPlanningDate] = useState<string | null>(null);
  const [planNoteByDate, setPlanNoteByDate] = useState<Record<string, string>>({});
  const [pinsByDate, setPinsByDate] = useState<Record<string, string[]>>({});
  // Plan results that land after the sheet closed (or unmounted) are dropped.
  const planGuard = useRef(createRunGuard()).current;
  useEffect(() => () => planGuard.invalidate(), [planGuard]);

  // Fetch wardrobe items once when planner opens
  useEffect(() => {
    if (isOpen && user?.id) {
      searchItemToWardrobeService.getWardrobeItems(user.id)
        .then(items => setWardrobeItems(items))
        .catch(() => { /* non-critical */ });
      // Re-pull cloud planned outfits so plans made on another device appear here.
      void refreshFromCloud();
    }
    if (!isOpen) {
      setWardrobeItems([]);
      enrichedDates.current.clear();
      setIsEditingOutfit(false);
      planGuard.invalidate();
      setDraftByDate({});
      setPlanNoteByDate({});
      setPinsByDate({});
      setPlanningDate(null);
    }
  }, [isOpen, user?.id, refreshFromCloud, planGuard]);

  useEffect(() => {
    if (!isOpen) return;
    widgetAutomationService.getWidgetTryOnEnabledDefault()
      .then(setWidgetAutomationEnabled)
      .catch(() => setWidgetAutomationEnabled(false));
  }, [isOpen]);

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
    const enrichedOutfit = { ...rawOutfit, items: enrichedItems };
    setOutfitForDate(selectedDate, enrichedOutfit);
    if (user?.id) {
      void plannedOutfitService.upsertApprovedOutfit({
        userId: user.id,
        dateKey: selectedDate,
        outfit: enrichedOutfit,
        widgetTryOnEnabled: Boolean(enrichedOutfit.widgetTryOnEnabled ?? widgetAutomationEnabled),
      }).catch(() => { /* Non-critical sync; local planner already updated. */ });
    }
  }, [rawOutfit, selectedDate, wardrobeItems, setOutfitForDate, user?.id, widgetAutomationEnabled]);

  const selectedOutfit = days[selectedDate]?.outfit;
  const askWear = useMemo(
    () => Boolean(selectedDay && shouldAskWear(selectedDay, plannerDateUtils.formatDateKey(new Date()))),
    [selectedDay],
  );
  const dateLabel = useMemo(() => formatReadableDate(selectedDate), [selectedDate]);

  const refreshWidgetTryOnState = useCallback(async () => {
    if (!isOpen || !user?.id || !selectedOutfit) {
      setWidgetTryOnState({ status: null, errorCode: null, errorMessage: null });
      return;
    }
    const state = await plannedOutfitService.getWidgetTryOnState({
      userId: user.id,
      dateKey: selectedDate,
    });
    setWidgetTryOnState(state);
  }, [isOpen, selectedDate, selectedOutfit, user?.id]);

  useEffect(() => {
    void refreshWidgetTryOnState();
  }, [refreshWidgetTryOnState]);

  useEffect(() => {
    if (!selectedOutfit) {
      setSelectedWidgetTryOnEnabled(false);
      return;
    }
    const canGenerate = selectWidgetTryOnItems(selectedOutfit).canGenerate;
    setSelectedWidgetTryOnEnabled(Boolean((selectedOutfit.widgetTryOnEnabled ?? widgetAutomationEnabled) && canGenerate));
  }, [selectedOutfit, widgetAutomationEnabled]);

  const widgetTryOnIssue = useMemo(
    () => resolveWidgetTryOnGuidance({
      state: widgetTryOnState,
      toggleOn: selectedWidgetTryOnEnabled,
      selectionIssue: selectedOutfit
        ? describeWidgetTryOnSelectionIssue(selectWidgetTryOnItems(selectedOutfit))
        : null,
      openedFromWidget: widgetFixDate === selectedDate && Boolean(selectedOutfit),
    }),
    [widgetTryOnState, selectedWidgetTryOnEnabled, selectedOutfit, widgetFixDate, selectedDate],
  );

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
    if (user?.id) {
      void plannedOutfitService.deleteApprovedOutfit({ userId: user.id, dateKey: selectedDate })
        .catch(() => { /* Local remove should still stand if remote sync fails. */ });
    }
  }, [clearDay, selectedDate, user?.id]);

  const handleWidgetTryOnToggle = useCallback(async (enabled: boolean) => {
    if (!selectedOutfit) return;
    if (!user?.id) {
      Alert.alert('Sign in required', 'Please sign in to use the daily widget try-on.');
      return;
    }
    if (enabled) {
      const selection = selectWidgetTryOnItems(selectedOutfit);
      const issue = describeWidgetTryOnSelectionIssue(selection);
      if (issue) {
        Alert.alert(issue.title, issue.message);
        return;
      }
    }

    setWidgetToggleBusy(true);
    const previousValue = selectedWidgetTryOnEnabled;
    setSelectedWidgetTryOnEnabled(enabled);

    try {
      if (enabled && !(await widgetAutomationService.isAutomationEnabled())) {
        await widgetAutomationService.enableForUser();
      }

      const updatedOutfit = { ...selectedOutfit, widgetTryOnEnabled: enabled };
      setOutfitForDate(selectedDate, updatedOutfit);
      await plannedOutfitService.upsertApprovedOutfit({
        userId: user.id,
        dateKey: selectedDate,
        outfit: updatedOutfit,
        widgetTryOnEnabled: enabled,
      });
      await refreshWidgetTryOnState();
    } catch (error) {
      setSelectedWidgetTryOnEnabled(previousValue);
      Alert.alert(
        'Widget try-on unavailable',
        error instanceof Error ? error.message : 'We could not update widget try-on for this day.'
      );
    } finally {
      setWidgetToggleBusy(false);
    }
  }, [
    selectedOutfit,
    selectedDate,
    selectedWidgetTryOnEnabled,
    setOutfitForDate,
    refreshWidgetTryOnState,
    user?.id,
  ]);

  const saveEditedOutfit = useCallback((edited: PlannedOutfit) => {
    // The cloud row's wear answer is reset below; clear it locally too.
    const outfit = withoutWearAnswer(edited);
    setOutfitForDate(selectedDate, outfit);
    if (user?.id) {
      const userId = user.id;
      const dateKey = selectedDate;
      // A newly approved draft has no switch value yet: use the Daily Fit
      // default (explained once) instead of silently saving it off.
      void resolveWidgetTryOnForSave(outfit, userId)
        .then(widgetTryOnEnabled => {
          if (outfit.widgetTryOnEnabled !== widgetTryOnEnabled) {
            setOutfitForDate(dateKey, { ...outfit, widgetTryOnEnabled });
          }
          return plannedOutfitService.upsertApprovedOutfit({
            userId,
            dateKey,
            outfit: { ...outfit, widgetTryOnEnabled },
            widgetTryOnEnabled,
            resetWear: true,
          });
        })
        .then(() => refreshWidgetTryOnState())
        .catch(error => {
          console.warn('Failed to sync edited planner outfit:', error);
        });
    }
  }, [refreshWidgetTryOnState, selectedDate, setOutfitForDate, user?.id]);

  const requestUpdatedTryOn = useCallback(async () => {
    if (!user?.id) return;
    setWidgetToggleBusy(true);
    try {
      await plannedOutfitService.requestWidgetTryOnRegeneration({
        userId: user.id,
        dateKey: selectedDate,
      });
      await refreshWidgetTryOnState();
    } catch (error) {
      Alert.alert(
        'Try-on update unavailable',
        error instanceof Error ? error.message : 'We could not request an updated try-on.',
      );
    } finally {
      setWidgetToggleBusy(false);
    }
  }, [refreshWidgetTryOnState, selectedDate, user?.id]);

  const handleRequestUpdatedTryOn = useCallback(() => {
    Alert.alert(
      'Update try-on?',
      'The core outfit changed after processing started. Updating it uses one try-on credit.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Update try-on', onPress: () => void requestUpdatedTryOn() },
      ],
    );
  }, [requestUpdatedTryOn]);

  const handleWidgetTryOnFix = useCallback((action: WidgetTryOnFixAction) => {
    if (action === 'enable') void handleWidgetTryOnToggle(true);
    else if (action === 'edit') setIsEditingOutfit(true);
    else if (action === 'avatar') {
      closePlanner();
      navigation.navigate('TryOn');
    } else handleRequestUpdatedTryOn();
  }, [handleWidgetTryOnToggle, closePlanner, navigation, handleRequestUpdatedTryOn]);

  const handleEditItem = useCallback((itemIndex: number, newItem: OutfitItem) => {
    if (!selectedOutfit) return;
    const items = [...selectedOutfit.items];
    if (itemIndex >= items.length) items.push(newItem);
    else items[itemIndex] = newItem;
    haptics.tap();
    const validation = validateOutfit(items);
    saveEditedOutfit({
      ...selectedOutfit,
      items,
      missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
      clashWarning: validation.clashWarning ?? undefined,
      duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
    });
  }, [saveEditedOutfit, selectedOutfit]);

  const handleRemoveItem = useCallback((itemIndex: number) => {
    if (!selectedOutfit) return;
    const items = selectedOutfit.items.filter((_, index) => index !== itemIndex);
    const validation = validateOutfit(items);
    saveEditedOutfit({
      ...selectedOutfit,
      items,
      missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
      clashWarning: validation.clashWarning ?? undefined,
      duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
    });
  }, [saveEditedOutfit, selectedOutfit]);

  const setPlanNote = useCallback((date: string, note: string | null) => {
    setPlanNoteByDate(prev => {
      if (note === null) {
        if (!(date in prev)) return prev;
        const { [date]: _cleared, ...rest } = prev;
        return rest;
      }
      return { ...prev, [date]: note };
    });
  }, []);

  const dropDraft = useCallback((date: string) => {
    setDraftByDate(prev => {
      if (!(date in prev)) return prev;
      const { [date]: _dropped, ...rest } = prev;
      return rest;
    });
  }, []);

  /**
   * Plans one calendar day from the wardrobe (deterministic, no model call)
   * against the other stored days of its week, excluding the look on screen and
   * keeping the kept pieces. The result is an unsaved draft until saved.
   */
  const planSelectedDay = useCallback(async (current: PlannedOutfit | null) => {
    const date = selectedDate;
    if (!user?.id || planningDate) return;
    const run = planGuard.start();
    setPlanningDate(date);
    setPlanNote(date, null);
    try {
      const { weeklyForecast, plannerDays, base } = await loadPlannerBase(user.id, onboardingProfile);
      const day = await structuredWeeklyPlannerService.planDay(buildPlanThisDayInput({
        base,
        date,
        days: plannerDays,
        current,
        keptItemIds: pinsByDate[date],
      }));
      if (!planGuard.isCurrent(run)) return;
      if (day.outfit.items.length === 0) {
        setPlanNote(date, day.outfit.rationale || NO_OTHER_LOOK_RATIONALE);
        return;
      }
      const weather = buildDailyWeatherSnapshot(weeklyForecast, date);
      setDraftByDate(prev => ({ ...prev, [date]: weather ? { ...day.outfit, weather } : day.outfit }));
    } catch (error) {
      console.warn('Plan this day failed:', error);
      if (!planGuard.isCurrent(run)) return;
      setPlanNote(date, error instanceof Error && error.message ? error.message : 'We could not plan this day. Please try again.');
    } finally {
      if (planGuard.isCurrent(run)) setPlanningDate(null);
    }
  }, [onboardingProfile, pinsByDate, planGuard, planningDate, selectedDate, setPlanNote, user?.id]);

  const saveDraft = useCallback(() => {
    const draft = draftByDate[selectedDate];
    if (!draft) return;
    saveEditedOutfit(draft);
    haptics.success();
    dropDraft(selectedDate);
    setPlanNote(selectedDate, null);
  }, [draftByDate, dropDraft, saveEditedOutfit, selectedDate, setPlanNote]);

  /**
   * "Add" on the optional layer: the layer joins the look as an unsaved draft
   * (a saved look stays saved until the draft is saved).
   */
  const addLayerToSelected = useCallback((outfit: PlannedOutfit) => {
    const date = selectedDate;
    setDraftByDate(prev => ({ ...prev, [date]: addOptionalLayer(outfit) }));
  }, [selectedDate]);

  const togglePin = useCallback((item: OutfitItem) => {
    const id = pinIdOf(item);
    setPinsByDate(prev => {
      const current = prev[selectedDate] ?? [];
      return {
        ...prev,
        [selectedDate]: current.includes(id) ? current.filter(pinned => pinned !== id) : [...current, id],
      };
    });
  }, [selectedDate]);

  const selectedDraft = draftByDate[selectedDate];
  const hasUnsavedDrafts = Object.keys(draftByDate).length > 0;
  const isPlanningSelected = planningDate === selectedDate;
  const planningElsewhere = planningDate !== null && planningDate !== selectedDate;
  const selectedPlanNote = planNoteByDate[selectedDate];

  // Planned days in the month the calendar shows.
  const plannedCount = useMemo(
    () => countPlannedInMonth(summaries, visibleMonth),
    [summaries, visibleMonth],
  );

  return (
    <Modal visible={isOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={closePlanner}>
      {/* Closing drops unsaved "Plan this day" / "Try another look" drafts, so ask first. */}
      <EdgeSwipeBack onBack={closePlanner} guard={hasUnsavedDrafts ? confirmDiscardChanges : undefined}>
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
            selectedDraft ? (
              <View>
                <OutfitCollage
                  outfit={selectedDraft}
                  dateLabel={dateLabel}
                  pinnedItemIds={pinsByDate[selectedDate] ?? []}
                  onTogglePin={togglePin}
                  onAddOptionalLayer={() => addLayerToSelected(selectedDraft)}
                />
                <DayLookActions
                  isDraft
                  planning={isPlanningSelected}
                  busyElsewhere={planningElsewhere}
                  note={selectedPlanNote}
                  onSave={saveDraft}
                  onTryAnother={() => { void planSelectedDay(selectedDraft); }}
                  onDiscard={() => {
                    dropDraft(selectedDate);
                    setPlanNote(selectedDate, null);
                  }}
                  discardLabel={selectedOutfit ? 'Keep saved look' : 'Discard'}
                />
              </View>
            ) : selectedOutfit ? (
              <View>
                <OutfitCollage
                  outfit={selectedOutfit}
                  dateLabel={dateLabel}
                  onCollagePress={() => setIsEditingOutfit(true)}
                  pinnedItemIds={pinsByDate[selectedDate] ?? []}
                  onTogglePin={togglePin}
                  onAddOptionalLayer={() => addLayerToSelected(selectedOutfit)}
                />
                {selectedOutfit.items.length > 0 ? (
                  <DayLookActions
                    isDraft={false}
                    planning={isPlanningSelected}
                    busyElsewhere={planningElsewhere}
                    note={selectedPlanNote}
                    onTryAnother={() => { void planSelectedDay(selectedOutfit); }}
                  />
                ) : null}
                <View style={styles.widgetToggleRow}>
                  <View style={styles.widgetToggleCopy}>
                    <Text style={styles.widgetToggleTitle}>Widget try-on</Text>
                    <Text style={styles.widgetToggleDescription}>
                      Generate this approved look for the iOS widget.
                    </Text>
                  </View>
                  {widgetToggleBusy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Switch
                      value={selectedWidgetTryOnEnabled}
                      onValueChange={handleWidgetTryOnToggle}
                      trackColor={{ false: 'rgba(0,0,0,0.16)', true: 'rgba(121, 40, 202, 0.35)' }}
                      thumbColor={selectedWidgetTryOnEnabled ? colors.primary : '#fff'}
                    />
                  )}
                </View>
                {widgetTryOnIssue ? (
                  <View style={styles.widgetTryOnIssueCard} accessibilityRole="alert">
                    <AlertTriangle size={18} color="#9A6700" />
                    <View style={styles.widgetTryOnIssueCopy}>
                      <Text style={styles.widgetTryOnIssueTitle}>{widgetTryOnIssue.title}</Text>
                      <Text style={styles.widgetTryOnIssueMessage}>{widgetTryOnIssue.message}</Text>
                      {widgetTryOnIssue.action && widgetTryOnIssue.action !== 'update' ? (
                        <TouchableOpacity
                          style={styles.widgetTryOnFixButton}
                          onPress={() => handleWidgetTryOnFix(widgetTryOnIssue.action)}
                          disabled={widgetToggleBusy}
                          accessibilityRole="button"
                        >
                          <Text style={styles.widgetTryOnFixButtonText}>
                            {WIDGET_FIX_LABELS[widgetTryOnIssue.action]}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : null}
                {widgetTryOnIssue?.action === 'update' ? (
                  <TouchableOpacity
                    style={styles.updateTryOnButton}
                    onPress={handleRequestUpdatedTryOn}
                    disabled={widgetToggleBusy}
                  >
                    <RefreshCw size={16} color="#fff" />
                    <Text style={styles.updateTryOnButtonText}>Update try-on</Text>
                  </TouchableOpacity>
                ) : null}
                {askWear ? (
                  <View style={styles.wearPrompt}>
                    <Text style={styles.widgetToggleTitle}>Did you wear this?</Text>
                    <View style={styles.wearButtons}>
                      {WEAR_OPTIONS.map(option => (
                        <TouchableOpacity
                          key={option.status}
                          style={styles.wearButton}
                          accessibilityRole="button"
                          accessibilityLabel={option.label}
                          onPress={() => {
                            haptics.tap();
                            setWornStatus(selectedDate, option.status);
                          }}
                        >
                          <Text style={styles.wearButtonText}>{option.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ) : null}
                <TouchableOpacity style={styles.clearButton} onPress={handleClearDay}>
                  <Trash2 size={16} color={colors.text.secondary} />
                  <Text style={styles.clearButtonText}>Remove outfit</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <EmptyDayPlanner
                dateLabel={dateLabel}
                planning={isPlanningSelected}
                busyElsewhere={planningElsewhere}
                note={selectedPlanNote}
                onPlan={() => requestDayPlan(selectedDate)}
              />
            )
          ) : (
            <View style={styles.placeholderBox}>
              <Text style={styles.placeholderTitle}>Pick a day to view</Text>
              <Text style={styles.placeholderCopy}>Tap any date to see planned outfits.</Text>
            </View>
          )}
        </ScrollView>
        {selectedOutfit ? (
          <OutfitEditModal
            visible={isEditingOutfit}
            dateKey={selectedDate}
            outfit={selectedOutfit}
            wardrobeItems={wardrobeItems}
            onClose={() => setIsEditingOutfit(false)}
            onSwapItem={handleEditItem}
            onRemoveItem={handleRemoveItem}
            onSave={() => setIsEditingOutfit(false)}
            onSearchForItem={() => {}}
            isSaved
            searchGenderToken={searchGenderToken}
          />
        ) : null}
      </SafeAreaView>
      </EdgeSwipeBack>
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
  },
  widgetToggleRow: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  widgetToggleCopy: {
    flex: 1
  },
  widgetToggleTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary
  },
  widgetToggleDescription: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.secondary
  },
  widgetTryOnIssueCard: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(154, 103, 0, 0.24)',
    backgroundColor: 'rgba(255, 248, 225, 0.9)',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  widgetTryOnIssueCopy: {
    flex: 1,
  },
  widgetTryOnIssueTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6B4E00',
  },
  widgetTryOnIssueMessage: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B4E00',
  },
  widgetTryOnFixButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#6B4E00',
  },
  widgetTryOnFixButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  wearPrompt: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    backgroundColor: '#fff',
  },
  wearButtons: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  wearButton: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wearButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  updateTryOnButton: {
    marginHorizontal: 16,
    marginTop: 8,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  updateTryOnButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700'
  }
});

export default PlannerSheet;
