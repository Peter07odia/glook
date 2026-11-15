import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { wardrobePalette } from '../../constants/wardrobePalette';

interface WardrobeDetailDrawerProps {
  title: string;
  summary: string;
  expanded: boolean;
  disabled?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export function WardrobeDetailDrawer({
  title, summary, expanded, disabled, onToggle, children,
}: WardrobeDetailDrawerProps) {
  return (
    <View style={styles.drawer}>
      <TouchableOpacity
        style={styles.header}
        onPress={onToggle}
        disabled={disabled}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${summary || 'Not set'}`}
        accessibilityHint={expanded ? 'Collapse options' : 'Expand options'}
        accessibilityState={{ expanded, disabled: Boolean(disabled) }}
      >
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.summary, !summary && styles.placeholder]} numberOfLines={2}>
          {summary || 'Not set'}
        </Text>
        {expanded
          ? <ChevronUp size={17} strokeWidth={1.7} color={wardrobePalette.muted} />
          : <ChevronDown size={17} strokeWidth={1.7} color={wardrobePalette.muted} />}
      </TouchableOpacity>
      {expanded ? <View style={styles.options}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: wardrobePalette.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingVertical: 16,
  },
  title: {
    color: wardrobePalette.ink,
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 0,
  },
  summary: {
    flex: 1,
    color: wardrobePalette.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'right',
  },
  placeholder: { color: wardrobePalette.subtle },
  options: { paddingTop: 2, paddingBottom: 20 },
});
