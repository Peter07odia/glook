import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Check } from 'lucide-react-native';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { colorOptions, colorSwatch } from '../../lib/catalogColors';
import type { SearchResult } from '../../services/search/GoogleSearchService';
import type { PresentedProduct } from './productPresentation';

interface Props { product: PresentedProduct; maxWidth: number; onSelect: (product: SearchResult) => void }
function Swatch({ option }: { option: SearchResult }) {
  const hex = colorSwatch(option.catalog?.currentColor || '', option.catalog?.currentColorHex);
  return hex ? <View style={[styles.color, { backgroundColor: hex }]} />
    : <Image source={{ uri: option.image }} contentFit="cover" style={styles.color} cachePolicy="memory-disk" />;
}
function checkColor(option: SearchResult) {
  const hex = colorSwatch(option.catalog?.currentColor || '', option.catalog?.currentColorHex);
  if (!hex) return '#111827';
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 < 140 ? '#FFFFFF' : '#111827';
}
export default function ProductColorPicker({ product, maxWidth, onSelect }: Props) {
  const [options, setOptions] = useState<SearchResult[]>([]);
  const [opening, setOpening] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setOpening(null); setOptions([]); setExpanded(false);
    void catalogBrowseService.loadIndex().then(items => {
      if (generation.current === current) setOptions(colorOptions(product, items));
    }).catch(() => { if (generation.current === current) setOptions([]); });
    return () => { generation.current++; };
  }, [product.id, product.catalog?.detailPage]);
  const isSelected = (option: SearchResult) => option.id === product.id || option.url === product.url;
  const choose = async (option: SearchResult) => {
    if (opening) return;
    setExpanded(false);
    if (isSelected(option)) return;
    const current = generation.current;
    setOpening(option.id);
    try {
      const full = await catalogBrowseService.getFullProduct(option);
      if (generation.current === current) onSelect(full);
    } catch {
      if (generation.current === current) Alert.alert('Couldn’t load this color', 'Please try again.');
    } finally { if (generation.current === current) setOpening(null); }
  };
  if (options.length < 2) return null;
  const selected = options.find(isSelected) || options[0];
  const stacked = [selected, ...options.filter(option => option.id !== selected.id).slice(0, 2)];
  return <View testID="product-color-picker" style={[styles.picker, { maxWidth }]}>
    {expanded ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {options.map(option => <TouchableOpacity key={option.id} accessibilityRole="button"
        accessibilityLabel={`Choose ${option.catalog?.currentColor} color`} accessibilityState={{ selected: isSelected(option) }}
        onPress={() => void choose(option)} style={styles.target}>
        <View style={[styles.ring, isSelected(option) && styles.selected]}><Swatch option={option} />
          {isSelected(option) ? <View style={styles.check}><Check size={12} color={checkColor(option)} strokeWidth={2.4} /></View> : null}
        </View>
      </TouchableOpacity>)}
    </ScrollView> : <TouchableOpacity testID="color-stack" accessibilityRole="button"
      accessibilityLabel={`Show ${options.length} colors. Selected ${selected.catalog?.currentColor}`}
      accessibilityHint="Expands the available product colors" accessibilityState={{ expanded: false, busy: Boolean(opening), disabled: Boolean(opening) }}
      disabled={Boolean(opening)} onPress={() => setExpanded(true)} style={styles.stackTarget}>
      {stacked.slice().reverse().map((option, reverseIndex) => {
        const depth = stacked.length - reverseIndex - 1;
        return <View key={option.id} style={[styles.stackedSwatch, { left: 4 + depth * 6, top: 8 - depth * 2 }]}><Swatch option={option} /></View>;
      })}
      {opening ? <ActivityIndicator size="small" color="#111827" style={styles.check} /> : null}
    </TouchableOpacity>}
  </View>;
}
const styles = StyleSheet.create({
  picker: { paddingHorizontal: 4 },
  row: { alignItems: 'center' },
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stackTarget: { width: 52, height: 44 },
  stackedSwatch: { position: 'absolute', width: 28, height: 28, borderRadius: 14, padding: 1.5, backgroundColor: '#FFFFFF' },
  ring: { width: 28, height: 28, borderRadius: 14, padding: 3, borderWidth: 1.5, borderColor: 'transparent' },
  selected: { borderColor: '#111827' },
  color: { flex: 1, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(17,24,39,0.18)' },
  check: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
