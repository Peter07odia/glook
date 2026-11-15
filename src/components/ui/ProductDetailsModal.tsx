import React, { useState } from 'react';
import {
  View,
  Modal,
  TouchableOpacity,
  Image,
  Dimensions,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { X, ExternalLink, TrendingDown, TrendingUp, Shirt } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { Heading, AppText } from './Typography';
import { colors } from '../../constants/colors';
import { canTryOnProduct, formatBuyNowPriceLabel } from './productDetailsState';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';

const { width, height } = Dimensions.get('window');

interface PriceHistoryPoint {
  date: string;
  price: number;
}

interface ProductDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  product: {
    id: string;
    title: string;
    brand?: string;
    price?: number;
    currency?: string;
    originalPrice?: number;
    image?: string;
    url?: string;
    discount?: number;
  };
  onTryOn?: () => void;
}

export default function ProductDetailsModal({
  visible,
  onClose,
  product,
  onTryOn,
}: ProductDetailsModalProps) {
  const [imageError, setImageError] = useState(false);
  const canTryOn = Boolean(onTryOn) && canTryOnProduct(product);
  const buyNowPriceLabel = formatBuyNowPriceLabel(product);

  // Mock price history data (in a real implementation, this would come from database)
  const generatePriceHistory = (): PriceHistoryPoint[] => {
    if (!product.price) return [];

    const currentPrice = product.price;
    const basePrice = product.originalPrice || currentPrice * 1.2;
    const points: PriceHistoryPoint[] = [];

    // Generate 6 data points (last 6 weeks/months)
    for (let i = 5; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - (i * 7)); // 7 days apart

      let price: number;
      if (i === 0) {
        price = currentPrice; // Current price
      } else {
        // Random variation between current and original price
        const variance = (basePrice - currentPrice) * (i / 5);
        price = currentPrice + variance + (Math.random() * 10 - 5);
      }

      points.push({
        date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        price: Math.round(price * 100) / 100,
      });
    }

    return points;
  };

  const priceHistory = generatePriceHistory();

  // Calculate price statistics
  const calculatePriceStats = () => {
    if (priceHistory.length < 2) return null;

    const prices = priceHistory.map(p => p.price);
    const lowestPrice = Math.min(...prices);
    const highestPrice = Math.max(...prices);
    const averagePrice = prices.reduce((a, b) => a + b, 0) / prices.length;
    const currentPrice = product.price || 0;

    const percentFromLowest = ((currentPrice - lowestPrice) / lowestPrice) * 100;
    const isGoodDeal = currentPrice <= lowestPrice * 1.05; // Within 5% of lowest

    return {
      lowest: lowestPrice,
      highest: highestPrice,
      average: averagePrice,
      percentFromLowest,
      isGoodDeal,
    };
  };

  const stats = calculatePriceStats();

  const handleBuyNow = async () => {
    const fallbackUrl = () => {
      const terms = [product.brand, product.title].filter(Boolean).join(' ');
      return `https://www.google.com/search?q=${encodeURIComponent(terms + ' buy online')}`;
    };

    try {
      const targetUrl = product.url || fallbackUrl();
      await WebBrowser.openBrowserAsync(targetUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        controlsColor: colors.primary,
      });
    } catch {
      Alert.alert(
        'Unable to Open',
        'We couldn\u2019t open the product page right now. Please try again later.',
        [{ text: 'OK' }]
      );
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      transparent={false}
    >
      <EdgeSwipeBack onBack={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose} activeOpacity={0.7}>
            <X size={24} color={colors.text.primary} />
          </TouchableOpacity>
          <Heading level={3} style={styles.headerTitle}>
            Price Details
          </Heading>
          <View style={styles.headerSpacer} />
        </View>

        {/* Content */}
        <View style={styles.content}>
          <View style={styles.itemPreviewSection}>
            {product.image && !imageError ? (
              <Image
                source={{ uri: product.image }}
                style={styles.itemPreviewImage}
                onError={() => setImageError(true)}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.itemPreviewPlaceholder} />
            )}
          </View>

          <View style={styles.productInfo}>
            {product.brand && (
              <AppText variant="small" color="secondary" style={styles.brandText}>
                {product.brand.toUpperCase()}
              </AppText>
            )}
            <AppText style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </AppText>
          </View>

          {/* Current Price */}
          <View style={styles.priceSection}>
            {/* Price Stats */}
            {stats && (
              <View style={styles.priceStats}>
                <View style={styles.statItem}>
                  <AppText variant="small" color="secondary">
                    Lowest
                  </AppText>
                  <AppText style={styles.statValue}>
                    {product.currency || '$'}
                    {stats.lowest.toFixed(2)}
                  </AppText>
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statItem}>
                  <AppText variant="small" color="secondary">
                    Average
                  </AppText>
                  <AppText style={styles.statValue}>
                    {product.currency || '$'}
                    {stats.average.toFixed(2)}
                  </AppText>
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statItem}>
                  <AppText variant="small" color="secondary">
                    Highest
                  </AppText>
                  <AppText style={styles.statValue}>
                    {product.currency || '$'}
                    {stats.highest.toFixed(2)}
                  </AppText>
                </View>
              </View>
            )}

            {/* Deal indicator */}
            {stats && (
              <View style={[styles.dealIndicator, stats.isGoodDeal && styles.goodDeal]}>
                {stats.isGoodDeal ? (
                  <TrendingDown size={16} color="#10B981" />
                ) : (
                  <TrendingUp size={16} color="#F59E0B" />
                )}
                <AppText
                  style={[
                    styles.dealText,
                    stats.isGoodDeal ? styles.goodDealText : styles.normalDealText,
                  ]}
                >
                  {stats.isGoodDeal
                    ? '🎉 Great Deal! Near lowest price'
                    : `${Math.abs(Math.round(stats.percentFromLowest))}% above lowest price`}
                </AppText>
              </View>
            )}
          </View>
        </View>

        {/* Fixed Actions */}
        <View style={styles.actionButtons}>
          {canTryOn ? (
            <TouchableOpacity
              style={styles.tryOnButton}
              onPress={onTryOn}
              activeOpacity={0.8}
            >
              <Shirt size={18} color={colors.text.primary} />
              <AppText style={styles.tryOnButtonText}>Try On</AppText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.buyButton, canTryOn && styles.buyButtonBesideTryOn]}
            onPress={handleBuyNow}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={['#111827', '#6B7280']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.buyButtonGradient}
            >
              <AppText style={styles.buyButtonText}>
                Buy Now{buyNowPriceLabel ? ` · ${buyNowPriceLabel}` : ''}
              </AppText>
              <ExternalLink size={18} color="white" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      </EdgeSwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  closeButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    flex: 1,
    paddingTop: 8,
  },
  productInfo: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  itemPreviewSection: {
    marginHorizontal: 16,
    height: Math.min(width * 1.08, height * 0.5, 460),
    borderRadius: 14,
    backgroundColor: colors.background.off,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemPreviewImage: {
    width: '100%',
    height: '100%',
  },
  itemPreviewPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
  },
  brandText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 3,
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  priceSection: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  currentPriceContainer: {
    alignItems: 'center',
    marginBottom: 10,
  },
  currentPrice: {
    fontSize: 32,
    fontWeight: '700',
    color: '#111827',
    marginTop: 2,
  },
  discountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  originalPrice: {
    fontSize: 16,
    color: colors.text.secondary,
    textDecorationLine: 'line-through',
  },
  discountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  discountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#10B981',
  },
  priceStats: {
    flexDirection: 'row',
    backgroundColor: colors.background.off,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: colors.background.main,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary,
    marginTop: 3,
  },
  dealIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    padding: 9,
    borderRadius: 12,
    gap: 8,
  },
  goodDeal: {
    backgroundColor: '#D1FAE5',
  },
  dealText: {
    fontSize: 14,
    fontWeight: '600',
  },
  goodDealText: {
    color: '#10B981',
  },
  normalDealText: {
    color: '#F59E0B',
  },
  actionButtons: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
    flexDirection: 'row',
    gap: 10,
  },
  buyButton: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  buyButtonBesideTryOn: {
    flex: 1.8,
  },
  tryOnButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.main,
    gap: 8,
  },
  tryOnButtonText: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  buyButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  buyButtonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '700',
  },
});
