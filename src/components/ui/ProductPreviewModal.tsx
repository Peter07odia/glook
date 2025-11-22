import React, { useState, useEffect } from 'react';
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
  Alert,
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
import { smartUrlService } from '../../services/smartUrlService';
import { productEnrichmentService, EnrichedFashionResult } from '../../services/productEnrichmentService';
import { FashionLoader } from './FashionLoader';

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
    category?: string; // NEW: For building similar search terms
    // Enriched data fields
    enriched?: boolean;
    enrichedData?: {
      images: string[];
      variants?: Array<{
        id?: string;
        name: string;
        price?: string;
        image?: string;
        attributes: Record<string, string>;
        availability?: string;
      }>;
      features?: string[];
      specifications?: Record<string, string>;
      availability?: string;
      sizes?: string[];
      colors?: string[];
    };
    scrapingStatus?: 'pending' | 'success' | 'failed' | 'skipped';
  };
  isSaved?: boolean;
  onSave?: () => void;
  onTryOn?: () => void;
  onAddToWardrobe?: () => void;
  onShare?: () => void;
  onViewMoreLikeThis?: (searchTerm: string) => void; // NEW: Trigger similar item search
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
  onViewMoreLikeThis, // NEW: View More Like This callback
}: ProductPreviewModalProps) {
  const [imageError, setImageError] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [variantSizes, setVariantSizes] = useState<{[variantId: string]: number}>({});
  const [isEnriching, setIsEnriching] = useState(false);
  const [enrichedProduct, setEnrichedProduct] = useState<EnrichedFashionResult | null>(null);
  const [enrichmentError, setEnrichmentError] = useState<string | null>(null);

  // Trigger on-demand enrichment when modal opens
  useEffect(() => {
    const enrichProduct = async () => {
      if (!visible || !product.url || isEnriching) {
        return;
      }

      if (enrichedProduct && enrichedProduct.url === product.url) {
        return;
      }

      if (!productEnrichmentService.isAvailable()) {
        console.log('ℹ️ Product enrichment unavailable, using base product data');
        return;
      }

      console.log('🔧 Starting on-demand product enrichment for:', product.title);
      setIsEnriching(true);
      setEnrichmentError(null);

      try {
        const enrichedResult = await productEnrichmentService.enrichSingleProduct({
          id: product.id,
          title: product.title,
          brand: product.brand,
          price: product.price,
          image: product.image,
          url: product.url!,
          source: product.source || 'web',
        });

        if (enrichedResult.enriched && enrichedResult.enrichedData) {
          console.log('✅ Product enrichment completed successfully');
          setEnrichedProduct(enrichedResult);
        } else {
          console.log('ℹ️ Product enrichment completed but no additional data found');
          setEnrichedProduct(enrichedResult);
        }
      } catch (error) {
        console.error('❌ Product enrichment failed:', error);
        setEnrichmentError('Failed to load additional product details');
      } finally {
        setIsEnriching(false);
      }
    };

    enrichProduct();
  }, [
    visible,
    product.id,
    product.url,
    product.brand,
    product.price,
    product.image,
    product.title,
    isEnriching,
    enrichedProduct
  ]);

  // Reset state when modal closes
  useEffect(() => {
    if (!visible) {
      setEnrichedProduct(null);
      setEnrichmentError(null);
      setIsEnriching(false);
      setSelectedImageIndex(0);
      setImageError(false);
    }
  }, [visible]);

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

  const handleOpenWebsite = async () => {
    if (!product.url) {
      console.log('No URL available for product');
      Alert.alert(
        'No Purchase Link',
        "This product doesn't have a purchase link available.",
        [{ text: 'OK' }]
      );
      return;
    }

    setLoadingUrl(true);

    try {
      console.log('🔍 Resolving product URL for:', product.title);

      const resolution = await smartUrlService.resolveProductUrl(
        product.url,
        product.title,
        product.description
      );

      console.log('✅ URL resolution result:', resolution);

      if (resolution.success && resolution.url) {
        // Check if URL can be opened
        const canOpen = await Linking.canOpenURL(resolution.url);

        if (!canOpen) {
          console.log('⚠️ Cannot open resolved URL:', resolution.url);
          Alert.alert(
            'Cannot Open Link',
            'Unable to open this product link. Please try again later.',
            [{ text: 'OK' }]
          );
          return;
        }

        await Linking.openURL(resolution.url);
        console.log(`🛍️ Opened ${resolution.method} URL: ${resolution.url}`);
      } else {
        console.error('❌ Failed to resolve product URL:', resolution.error);
        // Fallback to original URL if available
        if (product.url) {
          const canOpen = await Linking.canOpenURL(product.url);

          if (!canOpen) {
            console.log('⚠️ Cannot open original URL:', product.url);
            Alert.alert(
              'Cannot Open Link',
              'Unable to open this product link. Please try again later.',
              [{ text: 'OK' }]
            );
            return;
          }

          await Linking.openURL(product.url);
        } else {
          Alert.alert(
            'Error',
            'Failed to open product link. No valid URL available.',
            [{ text: 'OK' }]
          );
        }
      }
    } catch (error) {
      console.error('❌ Error opening product URL:', error);
      // Last resort: try opening original URL
      try {
        if (product.url) {
          const canOpen = await Linking.canOpenURL(product.url);

          if (!canOpen) {
            console.log('⚠️ Cannot open fallback URL:', product.url);
            Alert.alert(
              'Cannot Open Link',
              'Unable to open this product link. Please try again later.',
              [{ text: 'OK' }]
            );
            return;
          }

          await Linking.openURL(product.url);
        } else {
          Alert.alert(
            'Error',
            'Failed to open product link. Please try again.',
            [{ text: 'OK' }]
          );
        }
      } catch (fallbackError) {
        console.error('❌ Even fallback URL failed:', fallbackError);
        Alert.alert(
          'Error',
          'Failed to open product link. Please try again.',
          [{ text: 'OK' }]
        );
      }
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleViewMoreLikeThis = () => {
    // Build search term from product details
    const category = product.category || 'fashion';
    const brand = product.brand || '';
    const searchTerm = `${category} ${brand} similar style`.trim();

    console.log('🔍 View More Like This triggered:', searchTerm);

    // Trigger callback to Emma chat screen
    onViewMoreLikeThis?.(searchTerm);

    // Close modal
    onClose();
  };

  const renderImageSection = () => {
    // Use enriched images if available, otherwise fall back to original
    const images = enrichedProduct?.enrichedData?.images || (product.image ? [product.image] : []);
    const currentImage = images[selectedImageIndex] || product.image;

    return (
      <View style={styles.imageSection}>
        {/* Close button */}
        <TouchableOpacity
          style={styles.closeButtonOverlay}
          onPress={onClose}
          activeOpacity={0.7}
        >
          <X size={28} color="#666" />
        </TouchableOpacity>

        {currentImage && !imageError ? (
          <Image
            source={{ uri: currentImage }}
            style={styles.productImage}
            onError={() => setImageError(true)}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Camera size={48} color={colors.text.secondary} />
            <AppText variant="small" color="secondary" style={styles.placeholderText}>
              No image available
            </AppText>
          </View>
        )}

        {/* Navigation arrows for multiple images */}
        {images.length > 1 && (
          <>
            <TouchableOpacity
              style={styles.navArrowLeft}
              onPress={() => setSelectedImageIndex(selectedImageIndex > 0 ? selectedImageIndex - 1 : images.length - 1)}
              activeOpacity={0.7}
            >
              <View style={styles.navArrowCircle}>
                <AppText style={styles.navArrowText}>‹</AppText>
              </View>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={styles.navArrowRight}
              onPress={() => setSelectedImageIndex(selectedImageIndex < images.length - 1 ? selectedImageIndex + 1 : 0)}
              activeOpacity={0.7}
            >
              <View style={styles.navArrowCircle}>
                <AppText style={styles.navArrowText}>›</AppText>
              </View>
            </TouchableOpacity>
          </>
        )}

        {/* Image gallery dots */}
        {images.length > 1 && (
          <View style={styles.imageDotsContainer}>
            <View style={styles.imageDots}>
              {images.map((_, index) => (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.imageDot,
                    selectedImageIndex === index && styles.imageDotActive
                  ]}
                  onPress={() => setSelectedImageIndex(index)}
                />
              ))}
            </View>
          </View>
        )}

        {/* Enrichment loading indicator */}
        {isEnriching && (
          <View style={styles.enrichmentLoader}>
            <FashionLoader size={20} />
          </View>
        )}
      </View>
    );
  };

  const extractActualBrand = (brand?: string, title?: string) => {
    // List of known fashion brands to prioritize over colors/descriptors
    const knownBrands = [
      'Nike', 'Adidas', 'Zara', 'H&M', 'Forever 21', 'Calvin Klein', 'Tommy Hilfiger',
      'Ralph Lauren', 'Levi\'s', 'Gap', 'Old Navy', 'Uniqlo', 'Mango', 'ASOS',
      'Gucci', 'Louis Vuitton', 'Prada', 'Chanel', 'Dior', 'Versace', 'Armani',
      'Michael Kors', 'Kate Spade', 'Coach', 'Tory Burch', 'Free People',
      'Urban Outfitters', 'American Eagle', 'Hollister', 'Abercrombie', 'J.Crew',
      'Banana Republic', 'Ann Taylor', 'Express', 'Victoria\'s Secret', 'Target',
      'Walmart', 'Amazon', 'Shein', 'Fashion Nova', 'PrettyLittleThing', 'Boohoo'
    ];
    
    // Colors and descriptors that shouldn't be brands
    const colorDescriptors = [
      'black', 'white', 'red', 'blue', 'green', 'yellow', 'pink', 'purple',
      'orange', 'brown', 'gray', 'grey', 'navy', 'hunter', 'forest', 'royal',
      'light', 'dark', 'bright', 'pastel', 'neon', 'vintage', 'classic'
    ];
    
    // If we have a brand, check if it's a color/descriptor
    if (brand) {
      const brandLower = brand.toLowerCase();
      
      // If brand is a color/descriptor, try to extract real brand from title
      if (colorDescriptors.some(color => brandLower.includes(color))) {
        if (title) {
          // Look for known brands in the title
          for (const knownBrand of knownBrands) {
            if (title.toLowerCase().includes(knownBrand.toLowerCase())) {
              return knownBrand;
            }
          }
        }
        // If no known brand found in title, return generic brand
        return 'Fashion Item';
      }
      
      // Check if brand is a known brand
      const matchedBrand = knownBrands.find(kb => 
        brandLower.includes(kb.toLowerCase()) || kb.toLowerCase().includes(brandLower)
      );
      
      if (matchedBrand) {
        return matchedBrand;
      }
      
      // Return original brand if it's not a color
      return brand;
    }
    
    // If no brand, try to extract from title
    if (title) {
      for (const knownBrand of knownBrands) {
        if (title.toLowerCase().includes(knownBrand.toLowerCase())) {
          return knownBrand;
        }
      }
    }
    
    return 'Fashion Item';
  };

  const renderProductInfo = () => {
    // Use enriched data when available
    const rawBrand = enrichedProduct?.enrichedData?.brand || product.brand;
    const actualBrand = extractActualBrand(rawBrand, product.title);
    
    const displayData = {
      brand: actualBrand,
      title: enrichedProduct?.enrichedData?.title || product.title,
      description: enrichedProduct?.enrichedData?.description || product.description,
      price: enrichedProduct?.enrichedData?.price || product.price,
      originalPrice: enrichedProduct?.enrichedData?.originalPrice || product.originalPrice,
      features: enrichedProduct?.enrichedData?.features || [],
      variants: enrichedProduct?.enrichedData?.variants || [],
      images: enrichedProduct?.enrichedData?.images || [],
    };

    return (
      <View style={styles.productInfo}>
        {/* Brand */}
        {displayData.brand && (
          <AppText style={styles.brandText}>
            {displayData.brand.toUpperCase()}
          </AppText>
        )}
        
        {/* Title */}
        <Heading level={2} style={styles.productTitle}>
          {displayData.title}
        </Heading>

        {/* Price */}
        <View style={styles.priceSection}>
          {displayData.price && (
            <AppText style={styles.priceText}>
              {displayData.price}
            </AppText>
          )}
          {displayData.originalPrice && displayData.originalPrice !== displayData.price && (
            <AppText style={styles.originalPriceText}>
              {displayData.originalPrice}
            </AppText>
          )}
        </View>

        {/* Details Section */}
        <View style={styles.detailsSection}>
          <AppText style={styles.sectionHeader}>Details</AppText>
          <AppText style={styles.detailsText}>
            {displayData.description || `Stylish ${displayData.brand || 'fashion'} piece perfect for any occasion. Available in multiple sizes with quality materials and modern design.`}
          </AppText>
        </View>

        {/* Variants Section - Show color/style variants, filter out size-only variants */}
        {(() => {
          const colorVariants = displayData.variants.filter(v => 
            v.attributes && 
            (v.attributes.color || v.attributes.style || v.attributes.pattern) &&
            !v.attributes.size // Exclude size-only variants
          );
          
          return colorVariants.length > 0 && (
            <View style={styles.variantsSection}>
              <AppText style={styles.sectionHeader}>Variants</AppText>
              <View style={styles.variantGrid}>
                {colorVariants.slice(0, 5).map((variant, index) => (
                  <TouchableOpacity
                    key={variant.id || index}
                    style={[
                      styles.variantItem,
                      selectedVariant === (variant.id || index.toString()) && styles.variantItemSelected,
                      variant.availability === 'out_of_stock' && styles.variantItemDisabled
                    ]}
                    onPress={() => {
                      if (variant.availability === 'out_of_stock') return;
                      
                      const variantId = variant.id || index.toString();
                      
                      // If clicking the same variant, cycle through sizes
                      if (selectedVariant === variantId) {
                        const currentSizeIndex = variantSizes[variantId] || 0;
                        const availableSizes = ['XS', 'S', 'M', 'L', 'XL'];
                        const nextSizeIndex = (currentSizeIndex + 1) % availableSizes.length;
                        
                        setVariantSizes(prev => ({
                          ...prev,
                          [variantId]: nextSizeIndex
                        }));
                      } else {
                        // If clicking a different variant, select it
                        setSelectedVariant(variantId);
                        if (!variantSizes[variantId]) {
                          setVariantSizes(prev => ({
                            ...prev,
                            [variantId]: 0 // Start with first size (XS)
                          }));
                        }
                      }
                    }}
                    activeOpacity={variant.availability === 'out_of_stock' ? 1 : 0.7}
                    disabled={variant.availability === 'out_of_stock'}
                  >
                    {variant.image ? (
                      <Image
                        source={{ uri: variant.image }}
                        style={styles.variantImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={[
                        styles.variantPlaceholder,
                        variant.attributes?.color && { backgroundColor: variant.attributes.color.toLowerCase() }
                      ]}>
                        <AppText style={styles.variantText}>
                          {variant.attributes?.color || variant.attributes?.style || variant.attributes?.pattern || variant.name}
                        </AppText>
                      </View>
                    )}
                    
                    {/* Size indicator for selected variant */}
                    {selectedVariant === (variant.id || index.toString()) && (
                      <View style={styles.sizeIndicator}>
                        <AppText style={styles.sizeIndicatorText}>
                          {['XS', 'S', 'M', 'L', 'XL'][variantSizes[variant.id || index.toString()] || 0]}
                        </AppText>
                      </View>
                    )}
                    
                    {/* Availability indicator */}
                    {variant.availability === 'out_of_stock' && (
                      <View style={styles.outOfStockOverlay}>
                        <AppText style={styles.outOfStockText}>Out</AppText>
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          );
        })()}

        {/* Sizes Section */}
        {displayData.sizes && displayData.sizes.length > 0 && (
          <View style={styles.sizesSection}>
            <AppText style={styles.sectionHeader}>Sizes</AppText>
            <View style={styles.sizesGrid}>
              {displayData.sizes.map((size, index) => (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.sizeItem,
                    selectedVariant === `size_${index}` && styles.sizeItemSelected
                  ]}
                  onPress={() => setSelectedVariant(`size_${index}`)}
                  activeOpacity={0.7}
                >
                  <AppText style={[
                    styles.sizeText,
                    selectedVariant === `size_${index}` && styles.sizeTextSelected
                  ]}>
                    {size}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

      </View>
    );
  };

  const renderActionButtons = () => (
    <View style={styles.actionButtonsNew}>
      {/* Buy Now Button */}
      <TouchableOpacity
        style={styles.buyNowButton}
        onPress={handleOpenWebsite}
        activeOpacity={0.8}
      >
        <AppText style={styles.buyNowText}>
          Buy Now
        </AppText>
        <ExternalLink size={18} color={colors.background.main} style={styles.buyNowIcon} />
      </TouchableOpacity>

      {/* Add to Wardrobe Button */}
      <TouchableOpacity
        style={styles.wardrobeButtonNew}
        onPress={onAddToWardrobe}
        activeOpacity={0.8}
      >
        <Plus size={18} color={colors.text.primary} />
        <AppText style={styles.wardrobeTextNew}>
          Add to Wardrobe
        </AppText>
      </TouchableOpacity>

      {/* View More Like This Button - NEW */}
      {onViewMoreLikeThis && (
        <TouchableOpacity
          style={styles.viewMoreButton}
          onPress={handleViewMoreLikeThis}
          activeOpacity={0.8}
        >
          <Eye size={18} color={colors.text.primary} />
          <AppText style={styles.viewMoreText}>
            View More Like This
          </AppText>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.containerNew}>
        {/* Content */}
        <ScrollView 
          style={styles.contentNew} 
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={true}
          alwaysBounceVertical={false}
          contentInsetAdjustmentBehavior="automatic"
        >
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
  // New Zara-style design
  containerNew: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  contentNew: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  scrollContent: {
    paddingBottom: 160, // Extra padding to ensure content doesn't hide behind buttons
  },
  imageSection: {
    position: 'relative',
    backgroundColor: '#F8F8F8',
    height: width * 1.2, // Taller aspect ratio like Zara
  },
  closeButtonOverlay: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  productImage: {
    width: width,
    height: width * 1.2,
  },
  navArrowLeft: {
    position: 'absolute',
    left: 16,
    top: '50%',
    marginTop: -25,
    zIndex: 5,
  },
  navArrowRight: {
    position: 'absolute',
    right: 16,
    top: '50%',
    marginTop: -25,
    zIndex: 5,
  },
  navArrowCircle: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 25,
    width: 50,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navArrowText: {
    color: colors.background.main,
    fontSize: 24,
    fontWeight: 'bold',
  },
  imageDotsContainer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  imageDots: {
    flexDirection: 'row',
    gap: 8,
  },
  imageDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  imageDotActive: {
    backgroundColor: colors.background.main,
  },
  enrichmentLoader: {
    position: 'absolute',
    bottom: 60,
    right: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 12,
    padding: 8,
  },
  productInfo: {
    padding: 20,
    paddingBottom: 180, // Much more space for fixed buttons
  },
  brandText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 8,
    letterSpacing: 1,
  },
  productTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 16,
    lineHeight: 30,
  },
  priceSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
    gap: 12,
  },
  priceText: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },
  originalPriceText: {
    fontSize: 16,
    color: colors.text.secondary,
    textDecorationLine: 'line-through',
  },
  detailsSection: {
    marginBottom: 32,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 16,
  },
  detailsText: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
  },
  variantsSection: {
    marginBottom: 32,
  },
  variantGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  variantItem: {
    width: 60,
    height: 80,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.background.off,
  },
  variantImage: {
    width: '100%',
    height: '100%',
  },
  variantPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  variantText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },
  variantItemSelected: {
    borderWidth: 2,
    borderColor: '#7928CA',
  },
  variantItemDisabled: {
    opacity: 0.5,
  },
  sizeIndicator: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#7928CA',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 2,
    minWidth: 16,
    alignItems: 'center',
  },
  sizeIndicatorText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: '700',
  },
  outOfStockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  outOfStockText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: '700',
  },
  sizesSection: {
    marginBottom: 32,
  },
  sizesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sizeItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.text.secondary,
    borderRadius: 8,
    backgroundColor: colors.background.main,
    minWidth: 44,
    alignItems: 'center',
  },
  sizeItemSelected: {
    borderColor: '#7928CA',
    backgroundColor: '#F3F0FF',
  },
  sizeText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  sizeTextSelected: {
    color: '#7928CA',
  },
  enrichmentStatusNew: {
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 16,
  },
  enrichmentStatusTextNew: {
    fontSize: 12,
    color: '#0369A1',
    textAlign: 'center',
    fontWeight: '500',
  },
  actionButtonsNew: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
  },
  buyNowButton: {
    backgroundColor: '#7928CA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 8,
    gap: 8,
  },
  buyNowText: {
    color: colors.background.main,
    fontSize: 16,
    fontWeight: '700',
  },
  buyNowIcon: {
    marginLeft: 4,
  },
  wardrobeButtonNew: {
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.text.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 8,
    gap: 8,
  },
  wardrobeTextNew: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  viewMoreButton: {
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 8,
    gap: 8,
  },
  viewMoreText: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '600',
  },

  // Legacy styles (keeping for compatibility)
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  content: {
    flex: 1,
  },
  imagePlaceholder: {
    width: width,
    height: width * 1.2,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.off,
  },
  placeholderText: {
    marginTop: 8,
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
  // New styles for enrichment features
  imageNavigation: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  imageDots: {
    flexDirection: 'row',
    gap: 8,
  },
  imageDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  imageDotActive: {
    backgroundColor: colors.background.main,
  },
  enrichmentLoader: {
    position: 'absolute',
    bottom: 60,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 6,
  },
  enrichmentText: {
    color: colors.background.main,
    fontSize: 10,
  },
  featuresSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontWeight: '600',
    marginBottom: 8,
    color: colors.text.primary,
  },
  featureItem: {
    marginBottom: 4,
  },
  featureText: {
    color: colors.text.secondary,
    lineHeight: 18,
  },
  optionsSection: {
    marginBottom: 16,
  },
  optionGroup: {
    marginBottom: 12,
  },
  optionLabel: {
    fontWeight: '600',
    marginBottom: 6,
    color: colors.text.primary,
  },
  optionItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  colorOption: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.background.off,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  sizeOption: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.background.off,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  optionText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '500',
  },
  enrichmentStatus: {
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
  },
  enrichmentStatusText: {
    color: '#0369A1',
    fontSize: 10,
    fontWeight: '500',
    textAlign: 'center',
  },
  enrichmentError: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
  },
  enrichmentErrorText: {
    color: '#DC2626',
    fontSize: 10,
    fontWeight: '500',
    textAlign: 'center',
  },
});
