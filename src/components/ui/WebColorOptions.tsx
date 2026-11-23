import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../../constants/colors';
import { haptics } from '../../lib/haptics';
import { openColorOption } from '../../services/shoppingProductDetailsService';
import type { SearchResult } from '../../services/search/GoogleSearchService';
import type { ColorOption } from '../../../supabase/functions/_shared/shoppingProductDetails';

const MESSAGES: Record<string, string> = {
  expired: 'That colour can’t be loaded right now. Search again to refresh it.',
  limit: 'Colour details are paused for today. Try again tomorrow.',
};

/** "Colours" for a web product: picking one loads that colour's photos, price and stores. */
export default function WebColorOptions({ product, onSelect }: { product: SearchResult; onSelect: (product: SearchResult) => void }) {
  const options = product.enrichedData?.colorOptions ?? [];
  const current = product.enrichedData?.selectedColor ?? options.find(option => option.selected)?.name;
  const [loading, setLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { setLoading(null); setMessage(null); }, [product.id]);
  if (options.length < 2) return null;

  const pick = async (option: ColorOption) => {
    if (loading || option.name === current) return;
    haptics.tap();
    setLoading(option.name);
    setMessage(null);
    const result = await openColorOption(product, option);
    setLoading(null);
    if (typeof result === 'string') setMessage(MESSAGES[result] ?? 'That colour couldn’t be loaded. Please try again.');
    else onSelect(result);
  };

  return (
    <View style={styles.section} testID="web-color-options">
      <Text style={styles.heading}>
        Colours{current ? <Text style={styles.current}>{`  ${current}`}</Text> : null}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {options.map(option => {
          const selected = option.name === current;
          return (
            <TouchableOpacity key={option.name} style={[styles.chip, selected && styles.chipSelected]} onPress={() => void pick(option)}
              disabled={Boolean(loading)} accessibilityRole="button" accessibilityLabel={`Colour ${option.name}`}
              accessibilityState={{ selected, busy: loading === option.name }} activeOpacity={0.75}>
              {loading === option.name ? <ActivityIndicator size="small" color={colors.text.secondary} style={styles.spinner} /> : null}
              <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>{option.name}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {message ? <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, paddingBottom: 14 },
  heading: { paddingHorizontal: 20, fontFamily: 'System', fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.text.primary },
  current: { fontWeight: '400', color: colors.text.secondary },
  row: { gap: 8, paddingHorizontal: 20 },
  chip: { maxWidth: 240, minHeight: 36, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, borderRadius: 18,
    borderWidth: 1, borderColor: colors.border.light, backgroundColor: colors.background.main },
  chipSelected: { borderColor: colors.text.primary, borderWidth: 1.5 },
  chipText: { fontFamily: 'System', fontSize: 13, lineHeight: 18, color: colors.text.primary },
  chipTextSelected: { fontWeight: '600' },
  spinner: { marginRight: 6 },
  message: { paddingHorizontal: 20, fontFamily: 'System', fontSize: 12, lineHeight: 17, color: colors.text.secondary },
});
