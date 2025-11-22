import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  TouchableWithoutFeedback,
  StyleSheet,
  Dimensions,
  ScrollView,
  Animated,
  Easing,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Heart, MessageCircle, Share, Bookmark, MoreHorizontal, Verified, Shirt, Star, ShoppingCart } from 'lucide-react-native';
import { FashionPost } from '../services/fashionDataService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootTabParamList } from '../types/navigation';
import { useAuth } from '../contexts/AuthContext';
import { favoritesService } from '../services/favoritesService';
import ProductDetailsModal from './ui/ProductDetailsModal';
import ReviewsModal from './ui/ReviewsModal';

const { width, height } = Dimensions.get('window');

interface FashionFeedItemProps {
  post: FashionPost;
  isActive: boolean;
}

type NavigationProp = StackNavigationProp<RootTabParamList, 'Search'>;

export default function FashionFeedItem({ post, isActive }: FashionFeedItemProps) {
  const [isLiked, setIsLiked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showProductDetails, setShowProductDetails] = useState(false);
  const [showReviews, setShowReviews] = useState(false);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>(); // Using any for now since tab navigation needs special handling
  const { user } = useAuth();

  // Animation values for fade in/out
  const controlsOpacity = useRef(new Animated.Value(1)).current;

  // Toggle controls visibility with animation
  const toggleControls = () => {
    const newShowControls = !showControls;
    setShowControls(newShowControls);

    Animated.timing(controlsOpacity, {
      toValue: newShowControls ? 1 : 0,
      duration: 300,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start();
  };

  // Reset controls to visible when changing posts
  useEffect(() => {
    if (isActive && !showControls) {
      setShowControls(true);
      controlsOpacity.setValue(1);
    }
  }, [isActive]);

  // Check if item is already favorited on mount
  useEffect(() => {
    if (user?.id && post.itemId) {
      (async () => {
        const isFavorited = await favoritesService.isFavorited(user.id, post.itemId);
        setIsLiked(isFavorited);
      })();
    }
  }, [user?.id, post.itemId]);

  const formatNumber = (num: number): string => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + 'M';
    } else if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'K';
    }
    return num.toString();
  };

  const handleLike = async () => {
    if (!user?.id || !post.itemId) {
      console.log('⚠️ Cannot like: User not authenticated or missing item ID');
      return;
    }

    // Optimistic UI update
    const newLikedState = !isLiked;
    setIsLiked(newLikedState);
    console.log(`💖 ${newLikedState ? 'Liking' : 'Unliking'} item:`, post.itemId);

    try {
      if (newLikedState) {
        // Add to favorites
        const result = await favoritesService.addFavorite(user.id, post.itemId, 'discovery');
        if (!result.success) {
          console.error('❌ Failed to add favorite:', result.error);
          // Revert optimistic update on failure
          setIsLiked(false);
        }
      } else {
        // Remove from favorites
        const result = await favoritesService.removeFavorite(user.id, post.itemId);
        if (!result.success) {
          console.error('❌ Failed to remove favorite:', result.error);
          // Revert optimistic update on failure
          setIsLiked(true);
        }
      }
    } catch (error) {
      console.error('❌ Error toggling favorite:', error);
      // Revert optimistic update on error
      setIsLiked(!newLikedState);
    }
  };

  const handleSave = () => {
    setIsSaved(!isSaved);
  };

  // New handler functions for the new buttons
  const handleChat = () => {
    console.log('💬 Chat clicked for post:', post.id);
    // Navigate to Emma chat with product context
    navigation.navigate('Search', {
      productContext: {
        id: post.itemId || post.id,
        name: post.title || post.description,
        image: post.imageUrl,
        price: post.price,
        currency: post.currency,
        brand: post.brand,
        url: post.productUrl || post.sourceUrl,
        source: post.brand || post.user?.username
      }
    });
  };

  const handleTryOn = () => {
    console.log('Try-on clicked for post:', post.id);
    // TODO: Implement try-on functionality
  };

  const handleReviews = () => {
    console.log('⭐ Reviews clicked for post:', post.id);
    setShowReviews(true);
  };

  const handleBuy = () => {
    console.log('🛍️ Buy clicked for post:', post.id);
    setShowProductDetails(true);
  };

  const handleProfile = () => {
    console.log('Profile clicked for user:', post.user.username);
    // TODO: Navigate to profile page
  };

  // Calculate bottom spacing for tab bar with updated safe area handling
  const tabBarBaseHeight = 88;
  const safeAreaBottom = Math.max(insets.bottom, 8);
  const totalTabBarHeight = tabBarBaseHeight + safeAreaBottom;
  const bottomSpacing = totalTabBarHeight;

  return (
    <View style={styles.container}>
      {/* Tap area for toggling controls */}
      <TouchableWithoutFeedback onPress={toggleControls}>
        <View style={styles.tapArea}>
          {/* Main Image - Full Screen */}
          <Image
            source={{ uri: post.imageUrl }}
            style={styles.image}
            resizeMode="contain"
          />

          {/* Gradient Overlay */}
          <LinearGradient
            colors={['transparent', 'transparent', 'transparent', 'rgba(0,0,0,0.3)']}
            style={[styles.gradient, { height: bottomSpacing }]}
          />
        </View>
      </TouchableWithoutFeedback>

      {/* Right Side Actions - Animated */}
      <Animated.View
        style={[
          styles.rightActions,
          { bottom: bottomSpacing - 30, opacity: controlsOpacity },
        ]}
        pointerEvents={showControls ? 'auto' : 'none'}
      >
        {/* User Avatar */}
        <TouchableOpacity style={styles.avatarContainer} onPress={handleProfile}>
          <Image source={{ uri: post.user.avatar }} style={styles.avatar} />
          <View style={styles.followButton}>
            <Text style={styles.followButtonText}>+</Text>
          </View>
        </TouchableOpacity>

        {/* Like Button */}
        <TouchableOpacity style={styles.actionButton} onPress={handleLike}>
          <Heart
            size={30}
            color={isLiked ? '#FF3040' : 'white'}
            fill={isLiked ? '#FF3040' : 'transparent'}
          />
          <Text style={styles.actionText}>{formatNumber(post.likes + (isLiked ? 1 : 0))}</Text>
        </TouchableOpacity>

        {/* Chat Button - Ask Emma */}
        <TouchableOpacity style={styles.actionButton} onPress={handleChat}>
          <MessageCircle size={30} color="white" />
          <Text style={styles.actionText}>Ask Emma</Text>
        </TouchableOpacity>

        {/* Try-on Button */}
        <TouchableOpacity style={styles.actionButton} onPress={handleTryOn}>
          <Shirt size={30} color="white" />
          <Text style={styles.actionText}>Try On</Text>
        </TouchableOpacity>

        {/* Reviews Button */}
        <TouchableOpacity style={styles.actionButton} onPress={handleReviews}>
          <Star size={30} color="white" />
          <Text style={styles.actionText}>4.{Math.floor(Math.random() * 9) + 1}</Text>
        </TouchableOpacity>

        {/* Buy Button - Show real price or placeholder */}
        <TouchableOpacity style={styles.actionButton} onPress={handleBuy}>
          <ShoppingCart size={30} color="white" />
          <Text style={styles.actionText}>
            {post.price ? `${post.currency || '$'}${post.price}` : 'Shop'}
          </Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Bottom Content - Animated */}
      <Animated.View
        style={[
          styles.bottomContent,
          { bottom: bottomSpacing - 15, opacity: controlsOpacity },
        ]}
        pointerEvents={showControls ? 'auto' : 'none'}
      >
        {/* User Info */}
        <View style={styles.userInfo}>
          <Text style={styles.username}>
            @{post.user.username}
            {post.user.verified && (
              <Verified size={16} color="#1DA1F2" fill="#1DA1F2" style={styles.verifiedIcon} />
            )}
          </Text>
        </View>

        {/* Description - Limited to 11 words, hashtags in "see more" */}
        <TouchableOpacity onPress={() => setShowFullDescription(!showFullDescription)}>
          <Text style={styles.description}>
            {showFullDescription ? (
              post.description
            ) : (
              post.description.split(' ').filter(word => !word.startsWith('#')).slice(0, 11).join(' ') + '...'
            )}
            {(post.description.split(' ').filter(word => !word.startsWith('#')).length > 11 ||
              post.description.split(' ').some(word => word.startsWith('#'))) && (
              <Text style={styles.seeMore}>
                {showFullDescription ? ' See less' : ' See more'}
              </Text>
            )}
          </Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Product Details Modal */}
      <ProductDetailsModal
        visible={showProductDetails}
        onClose={() => setShowProductDetails(false)}
        product={{
          id: post.itemId || post.id,
          title: post.title || post.description,
          brand: post.brand,
          price: post.price,
          currency: post.currency,
          originalPrice: post.originalPrice,
          image: post.imageUrl,
          url: post.url,
          discount: post.discount,
        }}
      />

      {/* Reviews Modal */}
      <ReviewsModal
        visible={showReviews}
        onClose={() => setShowReviews(false)}
        product={{
          id: post.itemId || post.id,
          title: post.title || post.description,
          image: post.imageUrl,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width,
    height,
    position: 'relative',
    backgroundColor: 'black',
  },
  tapArea: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  image: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
  },
  gradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  rightActions: {
    position: 'absolute',
    right: 12,
    alignItems: 'center',
  },
  avatarContainer: {
    marginBottom: 16,
    alignItems: 'center',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: 'white',
    // Shadow for depth instead of background
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 6,
  },
  followButton: {
    position: 'absolute',
    bottom: -6,
    backgroundColor: '#FF3040',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  followButtonText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
  },
  actionButton: {
    alignItems: 'center',
    marginBottom: 16,
    // iOS shadow for depth
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.8,
    shadowRadius: 5,
    // Android shadow
    elevation: 8,
  },
  actionText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    // Strong text shadow for visibility on any background
    textShadowColor: 'rgba(0, 0, 0, 1)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  bottomContent: {
    position: 'absolute',
    left: 16,
    right: 80,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8, // Slightly more spacing like TikTok
  },
  username: {
    color: 'white',
    fontSize: 15,
    fontWeight: '700', // Bolder like TikTok
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0, 0, 0, 1)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  verifiedIcon: {
    marginLeft: 4,
  },
  title: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  description: {
    color: 'white',
    fontSize: 14,
    fontWeight: '400', // Regular weight like TikTok
    lineHeight: 20, // Better spacing for readability
    letterSpacing: 0.2,
    marginBottom: 10,
    textShadowColor: 'rgba(0, 0, 0, 1)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  seeMore: {
    color: 'rgba(255, 255, 255, 0.8)', // Slightly transparent like TikTok
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  tagsContainer: {
    marginBottom: 10,
  },
  tag: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    marginRight: 6,
  },
  tagText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '500',
  },
  categoryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#7928CA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoryText: {
    color: 'white',
    fontSize: 9,
    fontWeight: 'bold',
  },
}); 
