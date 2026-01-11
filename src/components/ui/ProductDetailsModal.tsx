import React, { useState } from 'react';
import {
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  StyleSheet,
  Linking,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, ExternalLink, TrendingDown, TrendingUp } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { Heading, AppText } from './Typography';
import { colors } from '../../constants/colors';

const { width } = Dimensions.get('window');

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
}

export default function ProductDetailsModal({
  visible,
  onClose,
  product,
}: ProductDetailsModalProps) {
  const [imageError, setImageError] = useState(false);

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
    if (!product.url) {
      console.log('⚠️ No purchase URL available');
      Alert.alert(
        'No Purchase Link',
        "This product doesn't have a purchase link available.",
        [{ text: 'OK' }]
      );
      return;
    }

    try {
      // Check if URL can be opened
      const canOpen = await Linking.canOpenURL(product.url);

      if (!canOpen) {
        console.log('⚠️ Cannot open URL:', product.url);
        Alert.alert(
          'Cannot Open Link',
          'Unable to open this product link. Please try again later.',
          [{ text: 'OK' }]
        );
        return;
      }

      // Open URL
      await Linking.openURL(product.url);
      console.log('🛍️ Opened product URL:', product.url);
    } catch (error) {
      console.error('❌ Error opening product URL:', error);
      Alert.alert(
        'Error',
        'Failed to open product link. Please try again.',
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
        <ScrollView
          style={styles.content}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Product Image & Info */}
          <View style={styles.productHeader}>
            {product.image && !imageError ? (
              <Image
                source={{ uri: product.image }}
                style={styles.productImage}
                onError={() => setImageError(true)}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.imagePlaceholder} />
            )}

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
          </View>

          {/* Current Price */}
          <View style={styles.priceSection}>
            <View style={styles.currentPriceContainer}>
              <AppText variant="small" color="secondary">
                Current Price
              </AppText>
              <Heading level={1} style={styles.currentPrice}>
                {product.currency || '$'}
                {product.price?.toFixed(2) || '0.00'}
              </Heading>

              {product.originalPrice && product.originalPrice > (product.price || 0) && (
                <View style={styles.discountRow}>
                  <AppText style={styles.originalPrice}>
                    {product.currency || '$'}
                    {product.originalPrice.toFixed(2)}
                  </AppText>
                  <View style={styles.discountBadge}>
                    <TrendingDown size={14} color="#10B981" />
                    <AppText style={styles.discountText}>
                      {Math.round(
                        ((product.originalPrice - (product.price || 0)) / product.originalPrice) * 100
                      )}
                      % OFF
                    </AppText>
                  </View>
                </View>
              )}
            </View>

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
        </ScrollView>

        {/* Fixed Buy Button */}
        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={styles.buyButton}
            onPress={handleBuyNow}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={['#7928CA', '#FF0080']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.buyButtonGradient}
            >
              <AppText style={styles.buyButtonText}>Buy Now</AppText>
              <ExternalLink size={18} color="white" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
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
  },
  scrollContent: {
    paddingBottom: 100,
  },
  productHeader: {
    flexDirection: 'row',
    padding: 20,
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  productImage: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: colors.background.off,
  },
  imagePlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: colors.background.off,
  },
  productInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  brandText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 4,
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  priceSection: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  currentPriceContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  currentPrice: {
    fontSize: 36,
    fontWeight: '700',
    color: '#7928CA',
    marginTop: 4,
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
    padding: 16,
    marginBottom: 16,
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
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
    marginTop: 4,
  },
  dealIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    padding: 12,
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
    paddingTop: 16,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
  },
  buyButton: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  buyButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  buyButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '700',
  },
});
