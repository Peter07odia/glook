import React, { useState } from 'react';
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

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 80) / 2; // Adjusted for chat container padding and margins

interface VisualResultCardProps {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  onPress?: () => void;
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
  aiAdvice?: string;
}

export default function VisualResultCard({
  id,
  title,
  brand,
  price,
  originalPrice,
  image,
  source = 'database',
  onPress,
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
  aiAdvice,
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

  const handleWardrobe = () => {
    console.log('🛍️ VisualResultCard: Try-on button pressed for item:', id);
    onWardrobe?.();
  };

  const handleLike = () => {
    onLike?.();
  };

  const handleChat = () => {
    onChat?.();
  };

  // Fixed larger height since everything is overlaid on image
  const getCardHeight = () => {
    return 320; // Bigger card height
  };

  return (
    <TouchableOpacity
      style={[styles.card, { height: getCardHeight() }]}
      onPress={onPress}
      activeOpacity={0.95}
    >
      <View style={styles.imageContainer}>
        {image && !hasError ? (
          <Image
            source={{ uri: image }}
            style={styles.image}
            onLoad={handleImageLoad}
            onError={handleImageError}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <ImageIcon size={28} color={colors.text.secondary} />
            <AppText variant="tiny" color="secondary" style={styles.placeholderText}>
              No image
            </AppText>
          </View>
        )}

        {isLoading && (
          <View style={styles.loadingOverlay}>
            <View style={styles.loadingSpinner} />
          </View>
        )}

        {/* Video indicator */}
        {isVideo && (
          <View style={styles.videoIndicator}>
            <AppText variant="tiny" style={styles.videoText}>
              VIDEO
            </AppText>
          </View>
        )}

        {/* Text overlay - bottom left */}
        <View style={styles.textOverlay}>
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
          
          {/* Emma's AI Advice */}
          {aiAdvice && (
            <View style={styles.aiAdviceContainer}>
              <AppText variant="tiny" style={styles.emmaLabel}>
                Emma's Tip:
              </AppText>
              <AppText variant="tiny" style={styles.aiAdviceText} numberOfLines={3}>
                {aiAdvice}
              </AppText>
            </View>
          )}
        </View>

        {/* Try On button - top left */}
        <TouchableOpacity
          style={styles.tryOnButtonTopLeft}
          onPress={handleWardrobe}
          activeOpacity={0.7}
        >
          <Shirt size={16} color="#FFFFFF" />
        </TouchableOpacity>

        {/* Like button - top right */}
        <TouchableOpacity
          style={styles.likeButton}
          onPress={handleLike}
          activeOpacity={0.7}
        >
          <Heart
            size={20}
            color={isLiked ? '#FF0080' : '#FFFFFF'}
            fill={isLiked ? '#FF0080' : 'none'}
          />
        </TouchableOpacity>

        {/* Discount badge if needed */}
        {discount && discount > 0 && (
          <View style={styles.discountBadge}>
            <AppText variant="tiny" style={styles.discountText}>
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
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 8,
    marginHorizontal: 2,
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
    height: 160,
    flex: 1,
  },
  image: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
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
  loadingSpinner: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.background.main,
    borderTopColor: '#7928CA',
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
    backgroundColor: '#7928CA',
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
    padding: 8,
    paddingBottom: 10,
    pointerEvents: 'none',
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
  // Emma's AI advice styles
  aiAdviceContainer: {
    marginTop: 6,
    backgroundColor: 'rgba(121, 40, 202, 0.9)', // Purple background for Emma's advice
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  emmaLabel: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  aiAdviceText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '400',
    lineHeight: 12,
    fontStyle: 'italic',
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
    backgroundColor: '#FF0080',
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