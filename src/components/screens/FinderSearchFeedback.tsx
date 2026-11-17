import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ProductBrand from '../ui/ProductBrand';
import type { SearchResult } from '../../services/search';
import { finderSourceName } from '../../services/finderProductDetailsService';

interface Props {
  results: SearchResult[];
  thumbnail: string | null;
  selectionLabel: string;
  selected: boolean;
  searching: boolean;
  hasHotspots: boolean;
  error: boolean;
  onWholeLook: () => void;
  onOpen: (product: SearchResult) => void;
}

/** A verified retailer listing is a source for a similar piece, not proof of the photo's original brand. */
export default function FinderSearchFeedback({ results, thumbnail, selectionLabel, selected, searching, hasHotspots, error, onWholeLook, onOpen }: Props) {
  const source = !searching && !error ? results.find(item => item.image && finderSourceName(item)) : undefined;
  const sourceName = source ? finderSourceName(source) : '';
  const row = <>
    {(source?.image || thumbnail) ? <Image source={{ uri: source?.image || thumbnail! }} style={styles.thumbnail} accessibilityIgnoresInvertColors /> : null}
    <View style={styles.label}>
      {source ? <><Text style={styles.eyebrow}>{source.finderMatchType === 'exact_image' ? 'Found at' : 'Similar piece from'}</Text><ProductBrand name={sourceName} /></>
        : <Text style={styles.context} numberOfLines={1}>{selected ? selectionLabel : 'Your photo'}</Text>}
    </View>
  </>;
  return <View style={styles.section}>
    <View style={styles.row}>
      {source ? <TouchableOpacity style={styles.source} accessibilityRole="button" accessibilityLabel={`View match from ${sourceName}`} onPress={() => onOpen(source)}>{row}</TouchableOpacity>
        : <View style={styles.source}>{row}</View>}
      {selected ? <TouchableOpacity accessibilityRole="button" onPress={onWholeLook} style={styles.action}><Text style={styles.whole}>Whole look</Text></TouchableOpacity> : null}
    </View>
    {!searching && !error ? <View style={styles.feedback} accessibilityLiveRegion="polite">
      {!results.length ? <Text style={styles.message}>Couldn't find that unique piece, but I can search for something similar.</Text> : null}
      <Text style={styles.hint}>{hasHotspots ? 'Tap a hotspot to find a specific item.' : 'Select an area to find a specific item.'}</Text>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  source: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, minWidth: 0 },
  thumbnail: { width: 44, height: 52, borderRadius: 10, resizeMode: 'contain', backgroundColor: '#F7F7F7' },
  label: { flex: 1, gap: 3, minWidth: 0 },
  eyebrow: { fontSize: 12, lineHeight: 17, color: '#6B7280' },
  context: { fontSize: 15, lineHeight: 21, color: '#111827' },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  whole: { fontSize: 12, fontWeight: '600', color: '#111827' },
  feedback: { paddingTop: 16, gap: 8 },
  message: { fontSize: 16, lineHeight: 24, color: '#111827' },
  hint: { fontSize: 13, lineHeight: 20, color: '#6B7280' },
});
