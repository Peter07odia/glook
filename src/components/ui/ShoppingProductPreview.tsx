import React, { useEffect, useMemo, useRef, useState } from 'react';
import { haptics } from '../../lib/haptics';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ArrowLeft, ChevronDown, ChevronUp, ExternalLink, Heart, Pencil, Plus, Search, ShoppingCart, Sparkles, X } from 'lucide-react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { colors } from '../../constants/colors';
import ProductBrand from './ProductBrand';
import ProductColorPicker from './ProductColorPicker';
import SimilarStylesShortcut from './SimilarStylesShortcut';
import SimilarCatalogProducts from './SimilarCatalogProducts';
import type { SearchResult } from '../../services/search/GoogleSearchService';
import ProductPhotoGallery from './ProductPhotoGallery';
import ProductOffersList from './ProductOffersList';
import WebColorOptions from './WebColorOptions';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';
import { structureProductDetails } from './productDetailsStructure';
import { formatProductPrice, getProductDisplayTitle, getProductBrand, getProductImages, getProductShopAction, hasProductDetails, type PresentedProduct } from './productPresentation';

interface Props {
  visible: boolean;
  product: PresentedProduct;
  onClose: () => void;
  onTryOn?: () => void;
  onAddToWardrobe?: () => void;
  onSave?: () => void;
  isSaved?: boolean;
  hidePrice?: boolean;
  hideBuyNowButton?: boolean;
  hideAddToWardrobeButton?: boolean;
  onViewMoreLikeThis?: () => void;
  onSelectSimilar?: (p: SearchResult) => void;
  onSelectVariant?: (p: SearchResult) => void;
  /** Wardrobe items: a small Edit button beside the title. */
  onEditDetails?: () => void;
  /** Wardrobe items: the shop link is a small cart button beside Try On instead of a full button. */
  compactShop?: boolean;
}

/** Gallery Index: shared by retail Discover, search and liked products. */
export default function ShoppingProductPreview({ visible, product, onClose, onTryOn, onAddToWardrobe,
  onSave, isSaved = false, hidePrice, hideBuyNowButton, hideAddToWardrobeButton, onViewMoreLikeThis, onSelectSimilar, onSelectVariant,
  onEditDetails, compactShop }: Props) {
  const { width, height } = useWindowDimensions();
  const measuredInsets = useSafeAreaInsets();
  // A fullscreen native modal can briefly report zero insets during refresh.
  const insets = {
    top: measuredInsets.top || initialWindowMetrics?.insets.top || 0,
    bottom: measuredInsets.bottom || initialWindowMetrics?.insets.bottom || 0,
    left: measuredInsets.left, right: measuredInsets.right,
  };
  const scroll=useRef<ScrollView>(null);
  const similarY=useRef(0);
  const [hasSimilar,setHasSimilar]=useState(false),[similarVisible,setSimilarVisible]=useState(false);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [openingShop, setOpeningShop] = useState(false);
  const images = useMemo(() => getProductImages(product), [product.image, product.enrichedData]);
  const brand = getProductBrand(product);
  const price = formatProductPrice(product.price, product.catalog?.currency || product.currency);
  const shop = !hideBuyNowButton ? getProductShopAction(product.url) : null;
  const details = hasProductDetails(product);
  const structuredDetails = useMemo(() => structureProductDetails(product.description, {
    title: product.title, brand: brand || undefined, features: product.enrichedData?.features,
  }), [product.description, product.title, brand, product.enrichedData?.features]);
  const mediaWidth = width - insets.left - insets.right;
  const galleryWidth = mediaWidth - 32;
  const heroHeight = Math.min(galleryWidth * 1.5, Math.max(260, (height - insets.top - insets.bottom) * 0.52));
  // Keep the chevrons just above the home indicator instead of lifting the
  // entire action footer by the full bottom safe-area inset.
  const footerBottomInset = Math.max(12, insets.bottom - 20);

  useEffect(() => { setIndex(current => Math.min(current, Math.max(0, images.length - 1))); }, [images.length]);
  useEffect(() => { setIndex(0); setExpanded(false); setDetailsOpen(false); }, [product.id, visible]);
  useEffect(()=>{setHasSimilar(false);setSimilarVisible(false);similarY.current=0;},[product.id]);

  const openShop = async () => {
    if (!shop || openingShop) return;
    setOpeningShop(true);
    try {
      // The retailer's exact link is authoritative. Do not rewrite it to a
      // guessed store homepage or a keyword search (including color queries).
      await WebBrowser.openBrowserAsync(shop.url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        controlsColor: colors.primary,
      });
    } catch {
      Alert.alert('Unable to open product', 'Please try the shopping link again.');
    } finally { setOpeningShop(false); }
  };

  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <EdgeSwipeBack onBack={onClose}>
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: footerBottomInset, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerButton} onPress={onClose}
          accessibilityRole="button" accessibilityLabel="Back to products"><ArrowLeft size={22} color={colors.text.primary} /></TouchableOpacity>
        <View style={styles.headerBrand}><ProductBrand name={brand} header /></View>
        {onSave ? <TouchableOpacity style={styles.headerButton} onPress={() => { haptics.tap(); onSave(); }}
          accessibilityRole="button" accessibilityLabel={`${isSaved ? 'Unlike' : 'Like'} ${product.title}`}
          accessibilityState={{ selected: isSaved }}>
          <Heart size={22} strokeWidth={1.7} color={isSaved ? colors.error : colors.text.primary} fill={isSaved ? colors.error : 'transparent'} />
        </TouchableOpacity> : <View style={styles.headerButton} />}
      </View>
      <ScrollView ref={scroll} key={product.id} scrollEventThrottle={64} onScroll={event=>{const {contentOffset,layoutMeasurement}=event.nativeEvent;setSimilarVisible(similarY.current>0 && contentOffset.y+layoutMeasurement.height>=similarY.current+140);}} testID="shopping-product-content" showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="never">
        <View style={[styles.productHeading, onEditDetails && styles.productHeadingRow]}>
          <View style={styles.productHeadingText}>
            <Text style={styles.title}>{getProductDisplayTitle(product)}</Text>
            {!hidePrice && price ? <Text style={styles.price}>{price}</Text> : null}
            {product.finder?.status === 'unavailable' ? <Text style={{ fontSize: 12, lineHeight: 18, color: '#6B7280', marginTop: 8 }}>View full details and the latest price at the store.</Text> : null}
          </View>
          {onEditDetails ? <TouchableOpacity style={styles.editButton} onPress={onEditDetails}
            accessibilityRole="button" accessibilityLabel="Edit product details">
            <Pencil size={14} color={colors.text.primary} /><Text style={styles.editText}>Edit</Text>
          </TouchableOpacity> : null}
        </View>
        <View style={styles.galleryFrame}>
          <ProductPhotoGallery key={product.id} images={images} title={product.title} width={galleryWidth}
            height={heroHeight} index={index} onIndexChange={setIndex} onExpand={() => setExpanded(true)} hideCounter />
          {visible&&(onSelectVariant||onSelectSimilar) ? <View style={styles.colorPickerPosition}><ProductColorPicker product={product} maxWidth={galleryWidth-20} onSelect={(onSelectVariant||onSelectSimilar)!} /></View> : null}
        </View>
        {images.length > 1 ? <View style={styles.galleryIndex}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbnails} contentContainerStyle={styles.thumbnailContent}>
            {images.map((uri, photoIndex) => <TouchableOpacity key={uri}
              accessibilityRole="button" accessibilityLabel={`Show product photo ${photoIndex + 1}`}
              accessibilityState={{ selected: photoIndex === index }} onPress={() => setIndex(photoIndex)}
              style={[styles.thumbnail, photoIndex === index && styles.thumbnailSelected]}>
              <Image source={{ uri }} style={styles.thumbnailImage} contentFit="cover" cachePolicy="memory-disk" />
            </TouchableOpacity>)}
          </ScrollView>
          <Text style={styles.indexLabel} accessibilityLabel="Product photos"
            accessibilityValue={{ min: 1, max: images.length, now: index + 1 }}>{index + 1} / {images.length}</Text>
        </View> : null}
        {onSelectVariant && product.enrichedData?.colorOptions?.length ? <WebColorOptions product={product as SearchResult} onSelect={onSelectVariant} /> : null}
        <View style={styles.info}>
          {!hideBuyNowButton && product.enrichedData?.offers?.length ? <ProductOffersList offers={product.enrichedData.offers} /> : null}
          {details ? <View style={styles.details}>
            <TouchableOpacity style={styles.disclosure} onPress={() => setDetailsOpen(value => !value)}
              accessibilityRole="button" accessibilityLabel="Product details" accessibilityState={{ expanded: detailsOpen }}>
              <Text style={styles.disclosureText}>Product details</Text>
              {detailsOpen ? <ChevronUp size={18} color={colors.text.secondary} /> : <ChevronDown size={18} color={colors.text.secondary} />}
            </TouchableOpacity>
            {detailsOpen ? <View style={styles.detailBody}>
              {structuredDetails.overview ? <Text style={styles.description}>{structuredDetails.overview}</Text> : null}
              {structuredDetails.bullets.length ? <View style={styles.bulletList}>
                {structuredDetails.bullets.map((bullet, bulletIndex) => <View key={`${bulletIndex}-${bullet}`} style={styles.bulletRow}>
                  <View style={styles.bulletDot} />
                  <Text style={[styles.description, styles.bulletText]}>{bullet}</Text>
                </View>)}
              </View> : null}
              {structuredDetails.facts.length ? <View style={styles.factTable}>
                {structuredDetails.facts.map(fact => <View key={fact.label} style={styles.factRow}>
                  <Text style={styles.factLabel}>{fact.label}</Text>
                  <View style={styles.factValues}>
                    {fact.values.map(value => <Text key={value} style={styles.factValue}>{value}</Text>)}
                  </View>
                </View>)}
              </View> : null}
            </View> : null}
          </View> : null}
          {onViewMoreLikeThis ? <TouchableOpacity style={styles.quietAction} onPress={onViewMoreLikeThis} accessibilityRole="button">
            <Search size={15} color={colors.text.secondary} /><Text style={styles.quietText}>More like this</Text>
          </TouchableOpacity> : null}
        </View>
          {!hideAddToWardrobeButton && onAddToWardrobe ? <TouchableOpacity style={styles.quietAction}
            onPress={onAddToWardrobe} accessibilityRole="button" accessibilityLabel="Add to Wardrobe">
            <Plus size={16} color={colors.text.secondary} /><Text style={styles.quietText}>Add to Wardrobe</Text>
          </TouchableOpacity> : null}
        {onSelectSimilar ? <View testID="similar-styles-anchor" onLayout={event=>{similarY.current=event.nativeEvent.layout.y;}}><SimilarCatalogProducts product={product} onSelect={onSelectSimilar} onAvailabilityChange={setHasSimilar} /></View> : null}
      </ScrollView>
      <View style={styles.footer}>
      {onTryOn || shop ? <View testID="product-actions" style={styles.actionRow}>
        {onTryOn ? <TouchableOpacity style={[styles.action, styles.primary]} onPress={() => { haptics.tap(); onTryOn(); }}
          accessibilityRole="button" accessibilityLabel="Try On" activeOpacity={0.85}>
          <Sparkles size={18} strokeWidth={1.7} color="#FFFFFF" /><Text style={[styles.actionText, styles.primaryText]}>Try On</Text>
        </TouchableOpacity> : null}
        {shop && compactShop ? <TouchableOpacity style={styles.cartButton} onPress={() => void openShop()}
          disabled={openingShop} accessibilityRole="link" accessibilityLabel={`${shop.label}${brand ? ` at ${brand}` : ''}`}
          accessibilityState={{ busy: openingShop, disabled: openingShop }} activeOpacity={0.85}>
          {openingShop ? <ActivityIndicator size="small" color={colors.text.primary} /> : <ShoppingCart size={19} strokeWidth={1.7} color={colors.text.primary} />}
        </TouchableOpacity> : null}
        {shop && !compactShop ? <TouchableOpacity style={[styles.action, styles.secondary]} onPress={() => void openShop()}
          disabled={openingShop} accessibilityRole="link" accessibilityLabel={`${shop.label}${brand ? ` at ${brand}` : ''}`}
          accessibilityState={{ busy: openingShop, disabled: openingShop }} activeOpacity={0.85}>
          {openingShop ? <ActivityIndicator size="small" color={colors.text.primary} /> : <ExternalLink size={17} strokeWidth={1.7} color={colors.text.primary} />}
          <Text style={styles.actionText}>{shop.label}</Text>
        </TouchableOpacity> : null}
      </View> : null}
      {hasSimilar ? <View testID="product-scroll-cue" style={styles.scrollCue}><SimilarStylesShortcut visible={visible&&!expanded&&!similarVisible}
        onPress={animated=>{if(similarY.current>0)scroll.current?.scrollTo({y:Math.max(0,similarY.current-12),animated});else scroll.current?.scrollToEnd({animated});}} /></View> : null}
      </View>
    </View>
    </EdgeSwipeBack>
    <Modal visible={visible && expanded} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setExpanded(false)}>
      <GestureHandlerRootView style={styles.screen}>
        <View style={[styles.expanded, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
          <ProductPhotoGallery key={`expanded-${product.id}`} images={images} title={product.title}
            width={mediaWidth} height={height - insets.top - insets.bottom} index={index} onIndexChange={setIndex} expanded />
          <TouchableOpacity style={[styles.overlayButton, styles.close, { top: insets.top + 12 }]}
            accessibilityRole="button" accessibilityLabel="Close full photo" onPress={() => setExpanded(false)}>
            <X size={21} color={colors.text.primary} />
          </TouchableOpacity>
        </View>
      </GestureHandlerRootView>
    </Modal>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingBottom: 8 },
  overlayButton: { position: 'absolute', top: 14, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.96)', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#111827', shadowOffset: { width: 0, height: 2 }, shadowRadius: 5, shadowOpacity: 0.06, elevation: 2 },
  close: { right: 16 },
  header: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerBrand: { flex: 1, alignItems: 'center', paddingHorizontal: 12 },
  productHeading: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 16 },
  productHeadingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  productHeadingText: { flex: 1 },
  editButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12,
    borderRadius: 18, borderWidth: 1, borderColor: colors.border.light },
  editText: { fontFamily: 'System', fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.text.primary },
  cartButton: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#A1A5AD',
    alignItems: 'center', justifyContent: 'center' },
  colorPickerPosition: { position:'absolute',left:10,bottom:10 },
  scrollCue: { height:44,alignItems:'center',justifyContent:'center' },
  galleryFrame: { marginHorizontal: 16, borderRadius: 18, overflow: 'hidden' },
  galleryIndex: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingHorizontal: 16, paddingVertical: 14 },
  thumbnails: { flex: 1 },
  thumbnailContent: { gap: 10 },
  thumbnail: { width: 48, height: 64, borderRadius: 10, padding: 2, borderWidth: 1.5, borderColor: 'transparent', overflow: 'hidden' },
  thumbnailSelected: { borderColor: colors.text.primary },
  thumbnailImage: { flex: 1, borderRadius: 7, backgroundColor: '#F5F5F5' },
  indexLabel: { fontSize: 12, lineHeight: 18, color: colors.text.secondary, paddingTop: 6 },
  info: { paddingHorizontal: 16, paddingTop: 2 },
  price: { fontFamily: 'System', fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.text.secondary },
  title: { fontFamily: 'System', fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.text.primary, marginBottom: 5 },
  details: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border.light },
  disclosure: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  disclosureText: { fontFamily: 'System', fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.text.primary, flexShrink: 1 },
  detailBody: { paddingBottom: 16, gap: 10 },
  description: { fontFamily: 'System', fontSize: 14, lineHeight: 21, color: colors.text.secondary },
  bulletList: { gap: 6 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  bulletDot: { width: 4, height: 4, borderRadius: 2, marginTop: 9, backgroundColor: colors.text.tertiary },
  bulletText: { flex: 1 },
  factTable: { marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border.light },
  factRow: { flexDirection: 'row', gap: 12, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border.light },
  factLabel: { width: 96, fontFamily: 'System', fontSize: 13, lineHeight: 20, fontWeight: '500', color: colors.text.primary },
  factValues: { flex: 1, gap: 2 },
  factValue: { fontFamily: 'System', fontSize: 13, lineHeight: 20, color: colors.text.secondary },
  quietAction: { minHeight: 48, paddingVertical: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 },
  quietText: { fontFamily: 'System', fontSize: 13, lineHeight: 20, color: colors.text.secondary },
  footer: { paddingHorizontal: 16, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border.light, backgroundColor: '#FFFFFF' },
  actionRow: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, minHeight: 48, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 28,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primary: { backgroundColor: colors.primary }, secondary: { borderWidth: 1, borderColor: '#A1A5AD' },
  actionText: { fontFamily: 'System', fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.text.primary, flexShrink: 1 },
  primaryText: { color: '#FFFFFF' },
  expanded: { flex: 1, backgroundColor: '#F5F5F5', justifyContent: 'center' },
});
