import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../../../constants/colors';

interface EmptyDayPlannerProps {
  dateLabel: string;
  planning: boolean;
  /** Gap rationale or error from the last attempt. */
  note?: string;
  /** Another day is being planned; only one runs at a time. */
  busyElsewhere?: boolean;
  onPlan: () => void;
}

export const BUSY_ELSEWHERE_LABEL = 'Planning another day…';

/** An empty calendar day: "Plan this day" plans it from the wardrobe. */
export const EmptyDayPlanner: React.FC<EmptyDayPlannerProps> = ({ dateLabel, planning, note, busyElsewhere = false, onPlan }) => {
  const disabled = planning || busyElsewhere;
  const label = busyElsewhere && !planning ? BUSY_ELSEWHERE_LABEL : 'Plan this day';
  return (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>{dateLabel}</Text>
      <TouchableOpacity
        style={[styles.primaryButton, disabled && styles.buttonBusy]}
        onPress={onPlan}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: planning }}
        activeOpacity={0.8}
      >
        {planning ? <ActivityIndicator size="small" color="#fff" /> : null}
        <Text style={styles.primaryButtonText}>{label}</Text>
      </TouchableOpacity>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
};

interface DayLookActionsProps {
  /** An unsaved look on screen: offers Save to planner and discard. */
  isDraft: boolean;
  planning: boolean;
  note?: string;
  /** Another day is being planned; only one runs at a time. */
  busyElsewhere?: boolean;
  onTryAnother: () => void;
  onSave?: () => void;
  onDiscard?: () => void;
  discardLabel?: string;
}

/** Actions under a day's look: "Try another look", plus "Save to planner" for an unsaved draft. */
export const DayLookActions: React.FC<DayLookActionsProps> = ({
  isDraft,
  planning,
  note,
  onTryAnother,
  onSave,
  onDiscard,
  discardLabel = 'Discard',
  busyElsewhere = false,
}) => {
  const tryDisabled = planning || busyElsewhere;
  const tryLabel = busyElsewhere && !planning ? BUSY_ELSEWHERE_LABEL : 'Try another look';
  return (
  <View style={styles.actions}>
    {isDraft ? <Text style={styles.draftLabel}>Not saved yet</Text> : null}
    <View style={styles.actionRow}>
      {isDraft && onSave ? (
        <TouchableOpacity
          style={[styles.primaryButton, planning && styles.buttonBusy]}
          onPress={onSave}
          disabled={planning}
          accessibilityRole="button"
          accessibilityLabel="Save to planner"
          accessibilityState={{ disabled: planning }}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryButtonText}>Save to planner</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        style={[styles.secondaryButton, tryDisabled && styles.buttonBusy]}
        onPress={onTryAnother}
        disabled={tryDisabled}
        accessibilityRole="button"
        accessibilityLabel={tryLabel}
        accessibilityState={{ disabled: tryDisabled, busy: planning }}
        activeOpacity={0.7}
      >
        {planning ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <Text style={styles.secondaryButtonText}>{tryLabel}</Text>
      </TouchableOpacity>
    </View>
    {isDraft && onDiscard ? (
      <TouchableOpacity
        style={styles.textButton}
        onPress={onDiscard}
        disabled={planning}
        accessibilityRole="button"
        accessibilityLabel={discardLabel}
      >
        <Text style={styles.textButtonText}>{discardLabel}</Text>
      </TouchableOpacity>
    ) : null}
    {note ? <Text style={[styles.note, styles.noteStart]}>{note}</Text> : null}
  </View>
  );
};

const styles = StyleSheet.create({
  emptyBox: {
    marginHorizontal: 16,
    padding: 24,
    borderRadius: 20,
    backgroundColor: 'rgba(121, 40, 202, 0.04)',
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  actions: {
    marginHorizontal: 16,
    marginTop: 12,
    gap: 8,
  },
  draftLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  buttonBusy: {
    opacity: 0.6,
  },
  textButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  textButtonText: {
    fontSize: 13,
    color: colors.text.secondary,
    textDecorationLine: 'underline',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  noteStart: {
    textAlign: 'left',
  },
});
