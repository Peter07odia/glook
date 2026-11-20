import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { X } from 'lucide-react-native';
import type { Hotspot } from '../../services/hotspotModel';
import type { SearchResult } from '../../services/search';
import type { TryOnOutfitPieceLink } from '../../types/navigation';
import { finderSourceName } from '../../services/finderProductDetailsService';
import { colors } from '../../constants/colors';
import { haptics } from '../../lib/haptics';
import type { PieceMatch } from './useFinderPhotoSearch';
import {
  chooseLookMatch, isWearable, lookPieceName, planLookPieces, swapLookMatch, toOutfitPieces, type LookPiece, type LookPiecePlan,
} from './lookTryOn';

interface Props {
  visible: boolean;
  hotspots: Hotspot[];
  matchFor: (hotspot: Hotspot) => Promise<PieceMatch>;
  poseFor: () => Promise<string | null>;
  /** Text shopping search, for pieces a crop can't find (under-layers, small accessories). */
  textSearch: (query: string) => Promise<SearchResult[]>;
  onClose: () => void;
  onTryOn: (pieces: TryOnOutfitPieceLink[], poseDirective: string | null) => void;
}

/**
 * Review step between Finder and the Try On canvas: each detected piece is
 * matched to a store listing, which is what the avatar wears. Pieces without
 * a listing fall back to the piece cropped from the user's photo.
 */
export default function TryOnLookSheet({ visible, hotspots, matchFor, poseFor, textSearch, onClose, onTryOn }: Props) {
  const insets = useSafeAreaInsets();
  const [pieces, setPieces] = useState<LookPiece[]>([]);
  // undefined while the photo's pose is being read; null when there isn't a usable one.
  const [pose, setPose] = useState<string | null | undefined>(undefined);
  const [matchPose, setMatchPose] = useState(true);
  const run = useRef(0);

  useEffect(() => {
    if (!visible) return;
    const current = ++run.current;
    const plan = planLookPieces(hotspots);
    setPose(undefined);
    poseFor().then(value => { if (run.current === current) setPose(value); }, () => { if (run.current === current) setPose(null); });
    setPieces(plan.map(entry => ({ ...entry, status: 'searching', included: true, match: null, alternatives: [], cropUrl: null, cropThumbnail: null })));
    const update = (key: string, change: (piece: LookPiece) => LookPiece) => {
      if (run.current === current) setPieces(previous => previous.map(piece => piece.key === key ? change(piece) : piece));
    };
    // Visible pieces: image search on the crop, keeping only listings of the same
    // kind of item. Under-layers, small accessories, and visible pieces whose
    // crop found nothing of their kind: the detector's description as a text search.
    const find = async (entry: LookPiecePlan) => {
      const label = entry.hotspot.label;
      let crop: { url: string; thumbnail: string } | null = null;
      if (entry.searchMode === 'image') {
        try {
          const found = await matchFor(entry.hotspot);
          crop = { url: found.uploadedImageUrl, thumbnail: found.thumbnail };
          const picked = chooseLookMatch(found.results, label);
          if (picked.match) return { ...picked, crop };
        } catch { /* Fall back to the description. */ }
      }
      try {
        const results = await textSearch(entry.hotspot.description?.trim() || lookPieceName(entry));
        return { ...chooseLookMatch(results, label), crop };
      } catch (error) {
        if (crop) return { match: null, alternatives: [], crop };
        throw error;
      }
    };
    for (const entry of plan) {
      find(entry).then(({ match, alternatives, crop }) => update(entry.key, piece => ({
        ...piece, match, alternatives, status: 'ready', cropUrl: crop?.url ?? null, cropThumbnail: crop?.thumbnail ?? null,
        // A covered or tiny piece's crop shows something else, so without a listing it is left out.
        included: Boolean(match || crop),
      }))).catch(() => update(entry.key, piece => ({ ...piece, status: 'failed', included: false })));
    }
    return () => { run.current++; };
  }, [visible, hotspots, matchFor, poseFor, textSearch]);

  const searching = pieces.some(piece => piece.included && piece.status === 'searching')
    || (matchPose && pose === undefined);
  const wearable = pieces.filter(piece => piece.included && isWearable(piece));
  const matched = wearable.filter(piece => piece.match).length;

  const setPiece = (key: string, change: (piece: LookPiece) => LookPiece) =>
    setPieces(previous => previous.map(piece => piece.key === key ? change(piece) : piece));

  const confirm = () => {
    const outfit = toOutfitPieces(pieces, Date.now());
    if (!outfit.length) return;
    haptics.tap();
    onTryOn(outfit, matchPose && pose ? pose : null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title} accessibilityRole="header">Try on this look</Text>
            <Text style={styles.subtitle}>Similar pieces from stores. Switch any off, or pick another match.</Text>
          </View>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <X size={22} color="#111827" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.list}>
          {pieces.length === 0 ? <Text style={styles.empty}>No wearable pieces were found in this photo. Try Select area on a single item instead.</Text> : null}
          {pieces.map(piece => <LookPieceRow key={piece.key} piece={piece}
            onToggle={included => setPiece(piece.key, current => ({ ...current, included }))}
            onSwap={next => { haptics.tap(); setPiece(piece.key, current => swapLookMatch(current, next)); }} />)}
        </ScrollView>

        <View style={styles.footer}>
          {pose !== null ? (
            <View style={styles.poseRow}>
              <View style={styles.poseText}>
                <Text style={styles.poseTitle}>Match the pose in the photo</Text>
                <Text style={styles.muted}>{pose === undefined ? 'Reading the pose…' : 'Your avatar will stand like this look.'}</Text>
              </View>
              <Switch value={matchPose} onValueChange={setMatchPose} accessibilityLabel="Match the pose in the photo"
                trackColor={{ true: colors.primary }} />
            </View>
          ) : null}
          <TouchableOpacity testID="try-on-look-cta" onPress={confirm} disabled={searching || wearable.length === 0}
            accessibilityRole="button" accessibilityState={{ disabled: searching || wearable.length === 0 }}
            style={[styles.cta, (searching || wearable.length === 0) && styles.ctaDisabled]}>
            {searching ? <ActivityIndicator color="#FFFFFF" /> : null}
            <Text style={styles.ctaText}>
              {searching ? 'Finding matches…' : wearable.length ? `Try on ${wearable.length} ${wearable.length === 1 ? 'piece' : 'pieces'}` : 'Nothing to try on'}
            </Text>
          </TouchableOpacity>
          {!searching && wearable.length > matched ? (
            <Text style={styles.note}>{`${wearable.length - matched} without a store match will use the piece from your photo.`}</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function LookPieceRow({ piece, onToggle, onSwap }: { piece: LookPiece; onToggle: (included: boolean) => void; onSwap: (next: SearchResult | null) => void }) {
  const name = lookPieceName(piece);
  const product = piece.match;
  const source = product ? finderSourceName(product) : '';
  const options = [...(product ? [product] : []), ...piece.alternatives];
  const shop = async () => { if (product?.url) await WebBrowser.openBrowserAsync(product.url); };

  return (
    <View style={[styles.row, !piece.included && styles.rowOff]}>
      <View style={styles.rowMain}>
        <Image source={product?.image ? { uri: product.image } : piece.cropThumbnail ? { uri: piece.cropThumbnail } : undefined}
          style={styles.image} accessibilityIgnoresInvertColors />
        <View style={styles.info}>
          <Text style={styles.eyebrow}>{name}</Text>
          {piece.status === 'searching' ? <Text style={styles.muted}>Finding a match…</Text>
            : piece.status === 'failed' ? <Text style={styles.muted}>Couldn't search this piece.</Text>
            : product ? <>
              <Text style={styles.productTitle} numberOfLines={2}>{product.title}</Text>
              <Text style={styles.muted} numberOfLines={1}>{[source, product.price].filter(Boolean).join(' · ')}</Text>
              <TouchableOpacity onPress={shop} accessibilityRole="link" accessibilityLabel={`Shop ${product.title}${source ? ` at ${source}` : ''}`} style={styles.shop}>
                <Text style={styles.shopText}>Shop</Text>
              </TouchableOpacity>
            </> : <Text style={styles.muted}>{piece.cropUrl ? 'No store match. Using the piece from your photo.' : 'No store match found.'}</Text>}
        </View>
        <Switch value={piece.included} onValueChange={onToggle} disabled={piece.status === 'failed'}
          accessibilityLabel={`Include ${name}`} trackColor={{ true: colors.primary }} />
      </View>
      {piece.status === 'ready' && piece.included && (options.length > 1 || (product && piece.cropUrl)) ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
          {options.map(option => (
            <TouchableOpacity key={option.id} onPress={() => onSwap(option)} accessibilityRole="button"
              accessibilityState={{ selected: option === product }} accessibilityLabel={`Wear ${option.title}`}
              style={[styles.option, option === product && styles.optionSelected]}>
              <Image source={{ uri: option.image }} style={styles.optionImage} accessibilityIgnoresInvertColors />
            </TouchableOpacity>
          ))}
          {piece.cropUrl ? (
            <TouchableOpacity onPress={() => onSwap(null)} accessibilityRole="button" accessibilityState={{ selected: !product }}
              accessibilityLabel={`Wear the ${name.toLowerCase()} from your photo`} style={[styles.option, !product && styles.optionSelected]}>
              <Image source={{ uri: piece.cropThumbnail || piece.cropUrl }} style={styles.optionImage} accessibilityIgnoresInvertColors />
              <Text style={styles.optionLabel}>Photo</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12, gap: 12 },
  headerText: { flex: 1, gap: 4 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#111827' },
  subtitle: { fontSize: 14, lineHeight: 20, color: '#6B7280' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
  empty: { fontSize: 15, lineHeight: 22, color: '#374151', paddingVertical: 24 },
  row: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB', padding: 12, gap: 10 },
  rowOff: { opacity: .5 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  image: { width: 64, height: 80, borderRadius: 10, backgroundColor: '#F3F4F6', resizeMode: 'cover' },
  info: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: { fontSize: 12, fontWeight: '600', color: '#6B7280', textTransform: 'uppercase', letterSpacing: .5 },
  productTitle: { fontSize: 15, lineHeight: 20, color: '#111827' },
  muted: { fontSize: 13, lineHeight: 18, color: '#6B7280' },
  shop: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  shopText: { fontSize: 13, fontWeight: '700', color: '#111827', textDecorationLine: 'underline' },
  options: { gap: 8 },
  option: { width: 52, height: 64, borderRadius: 8, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden', backgroundColor: '#F3F4F6' },
  optionSelected: { borderColor: '#111827' },
  optionImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  optionLabel: { position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', fontSize: 10, fontWeight: '600',
    color: '#FFFFFF', backgroundColor: 'rgba(17,24,39,.7)', paddingVertical: 1 },
  poseRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  poseText: { flex: 1, gap: 2 },
  poseTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#111827' },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E7EB' },
  cta: { minHeight: 52, borderRadius: 26, backgroundColor: '#111827', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaDisabled: { backgroundColor: '#9CA3AF' },
  ctaText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  note: { fontSize: 12, lineHeight: 17, color: '#6B7280', textAlign: 'center' },
});
