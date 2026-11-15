import React, { useState } from 'react';
import { haptics } from '../../lib/haptics';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Image,
  Dimensions,
  Text,
} from 'react-native';
import { Heart, MessageCircle, ShoppingBag, Star, ExternalLink, Globe, Database, ImageIcon, Shirt } from 'lucide-react-native';
import { AppText } from './Typography';
import { colors } from '../../constants/colors';
import { AppSpinner } from './FashionLoader';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 32) / 2; // Slightly smaller cards for better right margin

interface VisualResultCardProps {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  compact?: boolean; // For chat 2x2 grid layout
  cardWidth?: number;
  cardHeight?: number;
  imageResizeMode?: 'cover' | 'contain';
  onPress?: () => void;
  onTryOn?: () => void;
  onWardrobe?: () => void;
  onLike?: () => void;
  onChat?: () => void;
  isLiked?: boolean;
  discount?: number;
  isVideo?: boolean;
  rating?: number;
  reviewCount?: number;
  url?: string;
  availability?: 'in_stock' | 'limited' | 'out_of_stock';
  trending?: boolean;
}

export default function VisualResultCard({
  id,
  title,
  brand,
  price,
  originalPrice,
  image,
  source = 'database',
  compact = false,
  cardWidth,
  cardHeight,
  imageResizeMode = 'cover',
  onPress,
  onTryOn,
  onWardrobe,
  onLike,
  onChat,
  isLiked = false,
  discount,
  isVideo = false,
  rating,
  reviewCount,
  url,
  availability = 'in_stock',
  trending = false,
}: VisualResultCardProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const handleImageLoad = () => {
    setIsLoading(false);
  };

  const handleImageError = () => {
    setIsLoading(false);
    setHasError(true);
  };

  // Top-left primary action: prefer Try-On (the differentiator); fall back to
  // Wardrobe-add if the caller didn't wire onTryOn. This preserves backwards
  // compatibility for any call sites still passing only onWardrobe.
  const primaryAction = onTryOn ?? onWardrobe;
  const isPrimaryTryOn = Boolean(onTryOn);

  const handlePrimary = () => {
    primaryAction?.();
  };

  const handleLike = () => {
    haptics.tap();
    onLike?.();
  };

  const handleChat = () => {
    onChat?.();
  };

  // Fixed height for all contexts
  const resolvedCardWidth = cardWidth ?? CARD_WIDTH;
  const resolvedCardHeight = cardHeight ?? 320;
  const shouldContainImage = imageResizeMode === 'contain';

  return (
    <TouchableOpacity
      style={[styles.card, { width: resolvedCardWidth, height: resolvedCardHeight }]}
      onPress={onPress}
      activeOpacity={0.95}
    >
      <View style={[styles.imageContainer, { height: resolvedCardHeight }]}>
        {image && !hasError ? (
          <Image
            source={{ uri: image }}
            style={[styles.image, shouldContainImage && styles.containedImage]}
            onLoad={handleImageLoad}
            onError={handleImageError}
            resizeMode={imageResizeMode}
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <ImageIcon size={28} color={colors.text.secondary} />
            <AppText variant="small" color="secondary" style={styles.placeholderText}>
              No image
            </AppText>
          </View>
        )}

        {isLoading && (
          <View style={styles.loadingOverlay}>
            <AppSpinner size={24} color={colors.background.main} />
          </View>
        )}

        {/* Video indicator */}
        {isVideo && (
          <View style={styles.videoIndicator}>
            <AppText variant="small" style={styles.videoText}>
              VIDEO
            </AppText>
          </View>
        )}

        {/* Text overlay - bottom left */}
        <View style={[styles.textOverlay, shouldContainImage && styles.containedTextOverlay]}>
          {brand && (
            <AppText variant="small" style={styles.overlayBrand}>
              {brand}
            </AppText>
          )}
          <AppText variant="body" style={styles.overlayTitle} numberOfLines={2}>
            {title}
          </AppText>
          {price && (
            <AppText variant="body" style={styles.overlayPrice}>
              {price}
            </AppText>
          )}
        </View>

        {/* Primary action - top left (Try On when wired, else Wardrobe add) */}
        {primaryAction ? (
          <TouchableOpacity
            style={styles.tryOnButtonTopLeft}
            onPress={handlePrimary}
            activeOpacity={0.7}
          >
            {isPrimaryTryOn ? (
              <Shirt size={16} color="#FFFFFF" />
            ) : (
              <Shirt size={16} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        ) : null}

        {/* Like button - top right */}
        <TouchableOpacity
          style={styles.likeButton}
          onPress={handleLike}
          activeOpacity={0.7}
        >
          <Heart
            size={20}
            color={isLiked ? '#111827' : '#FFFFFF'}
            fill={isLiked ? '#111827' : 'none'}
          />
        </TouchableOpacity>

        {/* Discount badge if needed */}
        {discount && discount > 0 && (
          <View style={styles.discountBadge}>
            <AppText variant="small" style={styles.discountText}>
              -{discount}%
            </AppText>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    backgroundColor: colors.background.main,
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 20,
    marginHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 6,
    },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  imageContainer: {
    position: 'relative',
    height: 320,
    flex: 1,
  },
  image: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
  },
  containedImage: {
    backgroundColor: '#F3F4F6',
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    marginTop: 4,
    fontSize: 10,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  videoIndicator: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  videoText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  tryOnButtonTopLeft: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  likeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
    justifyContent: 'flex-end',
    padding: 12,
    paddingBottom: 16,
    pointerEvents: 'none',
  },
  containedTextOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  overlayBrand: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  overlayTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 16,
    marginBottom: 4,
  },
  overlayPrice: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  discountBadge: {
    position: 'absolute',
    top: 50,
    right: 12,
    backgroundColor: '#DC2626',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  discountText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  trendingBadge: {
    backgroundColor: '#111827',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  trendingText: {
    color: colors.background.main,
    fontSize: 9,
    fontWeight: '700',
  },
  limitedBadge: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  limitedText: {
    color: colors.background.main,
    fontSize: 9,
    fontWeight: '600',
  },
  outOfStockBadge: {
    backgroundColor: '#6B7280',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  outOfStockText: {
    color: colors.background.main,
    fontSize: 9,
    fontWeight: '600',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 4,
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 1,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.text.primary,
  },
  reviewText: {
    fontSize: 10,
    color: colors.text.secondary,
  },
});

export { VisualResultCard };
