import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import { colors } from '../../constants/colors';
import { haptics } from '../../lib/haptics';
import { bestOffer, type ProductOffer } from '../../../supabase/functions/_shared/shoppingProductDetails';

const COLLAPSED_ROWS = 4;

/** Second line under a store: shipping, then the first offer note Google gave. */
export function offerNote(offer: ProductOffer): string {
  const shipping = /^free$/i.test(offer.shipping) ? 'Free shipping'
    : offer.shipping ? `${offer.shipping.replace(/^\+\s*/, '')} shipping` : '';
  return [shipping, offer.details.find(detail => !/delivery|shipping/i.test(detail))].filter(Boolean).join(' · ');
}

/** "Where to buy": every store selling this product, lowest total first. */
export default function ProductOffersList({ offers }: { offers: ProductOffer[] }) {
  const [showAll, setShowAll] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  if (offers.length < 2) return null;
  const best = bestOffer(offers);
  const sorted = [...offers].sort((a, b) => (a.totalNumeric ?? Infinity) - (b.totalNumeric ?? Infinity));
  const rows = showAll ? sorted : sorted.slice(0, COLLAPSED_ROWS);

  const open = async (offer: ProductOffer) => {
    if (opening) return;
    haptics.tap();
    setOpening(offer.link);
    try {
      await WebBrowser.openBrowserAsync(offer.link, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        controlsColor: colors.primary,
      });
    } catch {
      Alert.alert('Unable to open store', 'Please try again.');
    } finally { setOpening(null); }
  };

  return (
    <View style={styles.section} testID="product-offers">
      <Text style={styles.heading} accessibilityRole="header">Where to buy</Text>
      {rows.map(offer => {
        const isBest = offer === best;
        const note = offerNote(offer);
        return (
          <TouchableOpacity key={offer.link} style={styles.row} onPress={() => void open(offer)} disabled={Boolean(opening)}
            accessibilityRole="link" accessibilityLabel={`${offer.store}, ${offer.total}${isBest ? ', lowest price' : ''}. Opens the store.`}
            accessibilityState={{ busy: opening === offer.link }} activeOpacity={0.7}>
            <View style={styles.storeColumn}>
              <View style={styles.storeLine}>
                <Text style={styles.store} numberOfLines={1}>{offer.store}</Text>
                {isBest ? <Text style={styles.badge}>Lowest price</Text> : null}
              </View>
              {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
            </View>
            <Text style={styles.total}>{offer.total}</Text>
            {opening === offer.link ? <ActivityIndicator size="small" color={colors.text.secondary} />
              : <ChevronRight size={18} color={colors.text.secondary} />}
          </TouchableOpacity>
        );
      })}
      {sorted.length > COLLAPSED_ROWS ? (
        <TouchableOpacity style={styles.more} onPress={() => setShowAll(value => !value)} accessibilityRole="button">
          <Text style={styles.moreText}>{showAll ? 'Show fewer stores' : `Show all ${sorted.length} stores`}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: 4, paddingBottom: 12 },
  heading: { fontFamily: 'System', fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.text.primary, paddingBottom: 4 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border.light },
  storeColumn: { flex: 1, minWidth: 0, gap: 2 },
  storeLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  store: { flexShrink: 1, fontFamily: 'System', fontSize: 15, lineHeight: 20, fontWeight: '500', color: colors.text.primary },
  badge: { fontFamily: 'System', fontSize: 11, lineHeight: 15, fontWeight: '600', color: '#0F7A3D',
    backgroundColor: '#E6F4EC', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  note: { fontFamily: 'System', fontSize: 12, lineHeight: 17, color: colors.text.secondary },
  total: { fontFamily: 'System', fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  more: { paddingVertical: 12 },
  moreText: { fontFamily: 'System', fontSize: 14, lineHeight: 19, fontWeight: '600', color: colors.text.primary },
});
