import React, { useState } from 'react';
import {
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  StyleSheet,
  Share,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { 
  X, 
  Heart, 
  Share2, 
  ExternalLink, 
  ShoppingBag, 
  Eye,
  Star,
  Plus,
  Bookmark,
  Camera
} from 'lucide-react-native';

import { Heading, AppText } from './Typography';
import { colors } from '../../constants/colors';

const { width, height } = Dimensions.get('window');

interface ProductPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  product: {
    id: string;
    title: string;
    brand?: string;
    price?: string;
    originalPrice?: string;
    image?: string;
    description?: string;
    url?: string;
    source?: 'web' | 'database';
    rating?: number;
    reviewCount?: number;
    discount?: number;
    fashionRelevance?: number;
    qualityScore?: number;
    aiFiltered?: boolean;
  };
  isSaved?: boolean;
  onSave?: () => void;
  onTryOn?: () => void;
  onAddToWardrobe?: () => void;
  onShare?: () => void;
}

export default function ProductPreviewModal({
  visible,
  onClose,
  product,
  isSaved = false,
  onSave,
  onTryOn,
  onAddToWardrobe,
  onShare,
}: ProductPreviewModalProps) {
  const [imageError, setImageError] = useState(false);

  const handleShare = async () => {
    try {
      const message = `Check out this ${product.brand ? product.brand + ' ' : ''}item: ${product.title}`;
      const shareOptions = {
        message: product.url ? `${message}\n${product.url}` : message,
        url: product.url,
      };
      
      await Share.share(shareOptions);
      onShare?.();
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const handleOpenWebsite = () => {
    if (product.url) {
      Linking.openURL(product.url).catch(err => {
        console.error('Error opening URL:', err);
      });
    }
  };

  const renderImageSection = () => (
    <View style={styles.imageSection}>
      {product.image && !imageError ? (
        <Image
          source={{ uri: product.image }}
          style={styles.productImage}
          onError={() => setImageError(true)}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.imagePlaceholder}>
          <Camera size={48} color={colors.text.secondary} />
          <AppText variant="small" color="secondary" style={styles.placeholderText}>
            No image available
          </AppText>
        </View>
      )}
      
      {/* AI Quality Indicators */}
      {product.aiFiltered && (
        <View style={styles.aiIndicators}>
          {product.fashionRelevance && product.fashionRelevance > 70 && (
            <View style={styles.qualityBadge}>
              <AppText variant="tiny" style={styles.qualityText}>
                High Fashion Relevance
              </AppText>
            </View>
          )}
          {product.qualityScore && product.qualityScore > 80 && (
            <View style={[styles.qualityBadge, styles.qualityBadgeGreen]}>
              <AppText variant="tiny" style={styles.qualityText}>
                High Quality
              </AppText>
            </View>
          )}
        </View>
      )}

      {/* Source indicator */}
      <View style={[styles.sourceIndicator, product.source === 'web' && styles.webSource]}>
        <AppText variant="tiny" style={styles.sourceText}>
          {product.source === 'web' ? 'WEB RESULT' : 'SHOP RESULT'}
        </AppText>
      </View>

      {/* Discount badge */}
      {product.discount && product.discount > 0 && (
        <View style={styles.discountBadge}>
          <AppText variant="small" style={styles.discountText}>
            -{product.discount}% OFF
          </AppText>
        </View>
      )}
    </View>
  );

  const renderProductInfo = () => (
    <View style={styles.productInfo}>
      {product.brand && (
        <AppText variant="small" color="secondary" style={styles.brand}>
          {product.brand}
        </AppText>
      )}
      
      <Heading level={3} style={styles.title}>
        {product.title}
      </Heading>

      {product.description && (
        <AppText variant="body" color="secondary" style={styles.description}>
          {product.description}
        </AppText>
      )}

      {/* Rating */}
      {product.rating && product.rating > 0 && (
        <View style={styles.ratingContainer}>
          <View style={styles.starsContainer}>
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                size={16}
                color={star <= (product.rating || 0) ? '#FFD700' : colors.text.secondary}
                fill={star <= (product.rating || 0) ? '#FFD700' : 'none'}
              />
            ))}
          </View>
          <AppText variant="small" style={styles.ratingText}>
            {product.rating.toFixed(1)}
          </AppText>
          {product.reviewCount && product.reviewCount > 0 && (
            <AppText variant="small" color="secondary">
              ({product.reviewCount} reviews)
            </AppText>
          )}
        </View>
      )}

      {/* Price */}
      <View style={styles.priceContainer}>
        {product.price && (
          <Heading level={4} style={styles.price}>
            {product.price}
          </Heading>
        )}
        {product.originalPrice && product.originalPrice !== product.price && (
          <AppText variant="body" style={styles.originalPrice}>
            {product.originalPrice}
          </AppText>
        )}
      </View>

      {/* AI Insights */}
      {product.aiFiltered && (
        <View style={styles.aiInsights}>
          <AppText variant="small" color="secondary" style={styles.aiTitle}>
            AI Quality Insights
          </AppText>
          <View style={styles.scoreContainer}>
            {product.fashionRelevance && (
              <View style={styles.scoreItem}>
                <AppText variant="tiny">Fashion Relevance</AppText>
                <View style={styles.scoreBar}>
                  <View 
                    style={[
                      styles.scoreFill, 
                      { width: `${product.fashionRelevance}%` }
                    ]} 
                  />
                </View>
                <AppText variant="tiny">{product.fashionRelevance}/100</AppText>
              </View>
            )}
            {product.qualityScore && (
              <View style={styles.scoreItem}>
                <AppText variant="tiny">Quality Score</AppText>
                <View style={styles.scoreBar}>
                  <View 
                    style={[
                      styles.scoreFill, 
                      { width: `${product.qualityScore}%` }
                    ]} 
                  />
                </View>
                <AppText variant="tiny">{product.qualityScore}/100</AppText>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );

  const renderActionButtons = () => (
    <View style={styles.actionButtons}>
      <TouchableOpacity
        style={[styles.actionButton, styles.saveButton, isSaved && styles.savedButton]}
        onPress={onSave}
        activeOpacity={0.8}
      >
        <Heart
          size={20}
          color={isSaved ? colors.background.main : '#7928CA'}
          fill={isSaved ? colors.background.main : 'none'}
        />
        <AppText 
          variant="small" 
          style={[styles.actionText, isSaved && styles.savedText]}
        >
          {isSaved ? 'Saved' : 'Save'}
        </AppText>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.actionButton, styles.wardrobeButton]}
        onPress={onAddToWardrobe}
        activeOpacity={0.8}
      >
        <Plus size={20} color={colors.background.main} />
        <AppText variant="small" style={styles.actionTextWhite}>
          Wardrobe
        </AppText>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.actionButton, styles.tryOnButton]}
        onPress={onTryOn}
        activeOpacity={0.8}
      >
        <Eye size={20} color={colors.background.main} />
        <AppText variant="small" style={styles.actionTextWhite}>
          Try On
        </AppText>
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={onClose}
            activeOpacity={0.7}
          >
            <X size={24} color={colors.text.primary} />
          </TouchableOpacity>
          
          <AppText variant="body" style={styles.headerTitle}>
            Product Details
          </AppText>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerAction}
              onPress={handleShare}
              activeOpacity={0.7}
            >
              <Share2 size={20} color={colors.text.primary} />
            </TouchableOpacity>

            {product.url && (
              <TouchableOpacity
                style={styles.headerAction}
                onPress={handleOpenWebsite}
                activeOpacity={0.7}
              >
                <ExternalLink size={20} color={colors.text.primary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Content */}
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {renderImageSection()}
          {renderProductInfo()}
        </ScrollView>

        {/* Fixed Action Buttons */}
        {renderActionButtons()}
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
    padding: 4,
  },
  headerTitle: {
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 12,
  },
  headerAction: {
    padding: 4,
  },
  content: {
    flex: 1,
  },
  imageSection: {
    position: 'relative',
    backgroundColor: colors.background.off,
  },
  productImage: {
    width: width,
    height: width, // Square aspect ratio
  },
  imagePlaceholder: {
    width: width,
    height: width,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.off,
  },
  placeholderText: {
    marginTop: 8,
  },
  aiIndicators: {
    position: 'absolute',
    top: 16,
    left: 16,
    gap: 8,
  },
  qualityBadge: {
    backgroundColor: '#7928CA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  qualityBadgeGreen: {
    backgroundColor: '#10B981',
  },
  qualityText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  sourceIndicator: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  webSource: {
    backgroundColor: '#7928CA',
  },
  sourceText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  discountBadge: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  discountText: {
    color: colors.background.main,
    fontWeight: '700',
  },
  productInfo: {
    padding: 20,
  },
  brand: {
    marginBottom: 4,
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    marginBottom: 12,
    lineHeight: 28,
  },
  description: {
    marginBottom: 16,
    lineHeight: 20,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 2,
  },
  ratingText: {
    fontWeight: '500',
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 8,
  },
  price: {
    color: '#7928CA',
  },
  originalPrice: {
    textDecorationLine: 'line-through',
    color: colors.text.secondary,
  },
  aiInsights: {
    backgroundColor: colors.background.off,
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  aiTitle: {
    fontWeight: '600',
    marginBottom: 12,
  },
  scoreContainer: {
    gap: 12,
  },
  scoreItem: {
    gap: 4,
  },
  scoreBar: {
    height: 6,
    backgroundColor: colors.background.main,
    borderRadius: 3,
    overflow: 'hidden',
  },
  scoreFill: {
    height: '100%',
    backgroundColor: '#7928CA',
    borderRadius: 3,
  },
  actionButtons: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 6,
  },
  saveButton: {
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: '#7928CA',
  },
  savedButton: {
    backgroundColor: '#7928CA',
  },
  wardrobeButton: {
    backgroundColor: '#10B981',
  },
  tryOnButton: {
    backgroundColor: '#7928CA',
  },
  actionText: {
    fontWeight: '600',
    color: '#7928CA',
  },
  savedText: {
    color: colors.background.main,
  },
  actionTextWhite: {
    fontWeight: '600',
    color: colors.background.main,
  },
});

export { ProductPreviewModal };