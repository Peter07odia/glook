import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Dimensions,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Animated,
  PanResponder,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, Star, Send, ThumbsUp, User, Edit3 } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { Heading, AppText } from './Typography';
import { colors } from '../../constants/colors';
import { useAuth } from '../../contexts/AuthContext';

const { width, height } = Dimensions.get('window');
const SHEET_HEIGHT = height * 0.6; // 60% of screen height

interface Review {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  rating: number;
  comment: string;
  createdAt: Date;
  likes: number;
  isLiked?: boolean;
}

interface ReviewsModalProps {
  visible: boolean;
  onClose: () => void;
  product: {
    id: string;
    title: string;
    image?: string;
  };
}

export default function ReviewsModal({
  visible,
  onClose,
  product,
}: ReviewsModalProps) {
  const { user } = useAuth();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showWriteReview, setShowWriteReview] = useState(false);

  // Refs
  const scrollViewRef = useRef<ScrollView>(null);

  // Animation for slide up/down
  const slideAnim = useRef(new Animated.Value(SHEET_HEIGHT)).current;

  // Pan responder for swipe down to close
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Only respond to downward swipes
        return gestureState.dy > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        // Only allow downward movement
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        // If swiped down more than 100px, close the modal
        if (gestureState.dy > 100) {
          handleClose();
        } else {
          // Otherwise, snap back to open position
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 50,
            friction: 8,
          }).start();
        }
      },
    })
  ).current;

  // Slide up animation when modal opens
  useEffect(() => {
    if (visible) {
      slideAnim.setValue(SHEET_HEIGHT);
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 50,
        friction: 8,
      }).start();
    }
  }, [visible]);

  // Close animation
  const handleClose = () => {
    Animated.timing(slideAnim, {
      toValue: SHEET_HEIGHT,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      onClose();
    });
  };

  // Load reviews (mock data for now - would come from database in production)
  useEffect(() => {
    if (visible) {
      // Mock reviews data
      const mockReviews: Review[] = [
        {
          id: '1',
          userId: 'user1',
          userName: 'Sarah Johnson',
          userAvatar: 'https://i.pravatar.cc/150?img=1',
          rating: 5,
          comment: 'Absolutely love this! The quality is amazing and it fits perfectly. Highly recommend! 💯',
          createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2 days ago
          likes: 24,
          isLiked: false,
        },
        {
          id: '2',
          userId: 'user2',
          userName: 'Michael Chen',
          userAvatar: 'https://i.pravatar.cc/150?img=2',
          rating: 4,
          comment: 'Great product! Only giving 4 stars because shipping took a bit longer than expected. But overall very satisfied with the quality.',
          createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // 5 days ago
          likes: 12,
          isLiked: false,
        },
        {
          id: '3',
          userId: 'user3',
          userName: 'Emma Davis',
          userAvatar: 'https://i.pravatar.cc/150?img=3',
          rating: 5,
          comment: 'This is my third purchase and I\'m never disappointed! The colors are vibrant and the material feels premium. 🌟',
          createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // 1 week ago
          likes: 31,
          isLiked: true,
        },
      ];

      setReviews(mockReviews);
    }
  }, [visible]);

  // Reset form when modal closes
  useEffect(() => {
    if (!visible) {
      setRating(0);
      setComment('');
      setShowWriteReview(false);
    }
  }, [visible]);

  // Scroll to compose form when it opens
  useEffect(() => {
    if (showWriteReview) {
      // Delay scroll to ensure form is rendered
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 300);
    }
  }, [showWriteReview]);

  const handleSubmitReview = async () => {
    if (rating === 0 || !comment.trim()) {
      console.log('⚠️ Rating and comment required');
      return;
    }

    if (!user?.id) {
      console.log('⚠️ User not authenticated');
      return;
    }

    setIsSubmitting(true);

    try {
      // TODO: In production, save to database
      const newReview: Review = {
        id: Date.now().toString(),
        userId: user.id,
        userName: user.user_metadata?.full_name || 'You',
        userAvatar: user.user_metadata?.avatar_url,
        rating,
        comment: comment.trim(),
        createdAt: new Date(),
        likes: 0,
        isLiked: false,
      };

      // Add to beginning of reviews list
      setReviews([newReview, ...reviews]);

      // Reset form
      setRating(0);
      setComment('');
      setShowWriteReview(false);

      console.log('✅ Review submitted successfully');
    } catch (error) {
      console.error('❌ Error submitting review:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLikeReview = (reviewId: string) => {
    setReviews(
      reviews.map((review) =>
        review.id === reviewId
          ? {
              ...review,
              isLiked: !review.isLiked,
              likes: review.isLiked ? review.likes - 1 : review.likes + 1,
            }
          : review
      )
    );
  };

  const formatDate = (date: Date): string => {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const calculateAverageRating = (): number => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, review) => acc + review.rating, 0);
    return sum / reviews.length;
  };

  const renderStarRating = (currentRating: number, onPress?: (rating: number) => void) => {
    return (
      <View style={styles.starContainer}>
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity
            key={star}
            onPress={() => onPress?.(star)}
            disabled={!onPress}
            activeOpacity={0.7}
          >
            <Star
              size={onPress ? 32 : 16}
              color="#FFB800"
              fill={star <= currentRating ? '#FFB800' : 'transparent'}
              strokeWidth={2}
            />
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  const averageRating = calculateAverageRating();

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="overFullScreen"
      transparent={true}
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        {/* Tappable overlay */}
        <TouchableOpacity
          style={styles.overlayTouchable}
          activeOpacity={1}
          onPress={handleClose}
        />

        {/* Bottom sheet */}
        <Animated.View
          style={[
            styles.sheet,
            {
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          {/* Draggable handle area */}
          <View {...panResponder.panHandlers} style={styles.handleArea}>
            <View style={styles.handle} />
          </View>

          <SafeAreaView edges={['bottom']} style={styles.sheetContent}>
            {/* Header with Rating */}
            <View style={styles.header}>
              {/* Average Rating Summary */}
              {reviews.length > 0 ? (
                <View style={styles.headerRatingContainer}>
                  <Heading level={1} style={styles.headerAverageRating}>
                    {averageRating.toFixed(1)}
                  </Heading>
                  <View style={styles.headerRatingInfo}>
                    {renderStarRating(Math.round(averageRating))}
                    <AppText variant="small" color="secondary" style={styles.reviewCount}>
                      {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                    </AppText>
                  </View>
                </View>
              ) : (
                <Heading level={3} style={styles.headerTitle}>
                  Reviews
                </Heading>
              )}
              <TouchableOpacity style={styles.closeButton} onPress={handleClose} activeOpacity={0.7}>
                <X size={24} color={colors.text.primary} />
              </TouchableOpacity>
            </View>

            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={styles.flex}
              keyboardVerticalOffset={100}
            >
              <ScrollView
                ref={scrollViewRef}
                style={styles.content}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Reviews List */}
                {reviews.length > 0 && (
                  <View style={styles.reviewsList}>
                    <AppText style={styles.sectionTitle}>Customer Reviews</AppText>

                    {reviews.map((review) => (
                      <View key={review.id} style={styles.reviewItem}>
                        {/* User Info */}
                        <View style={styles.reviewHeader}>
                          <View style={styles.reviewUser}>
                            {review.userAvatar ? (
                              <Image
                                source={{ uri: review.userAvatar }}
                                style={styles.userAvatar}
                              />
                            ) : (
                              <View style={styles.userAvatarPlaceholder}>
                                <User size={20} color={colors.text.secondary} />
                              </View>
                            )}
                            <View style={styles.reviewUserInfo}>
                              <AppText style={styles.userName}>{review.userName}</AppText>
                              <AppText variant="tiny" color="secondary">
                                {formatDate(review.createdAt)}
                              </AppText>
                            </View>
                          </View>

                          {/* Rating */}
                          {renderStarRating(review.rating)}
                        </View>

                        {/* Comment */}
                        <AppText style={styles.reviewComment}>{review.comment}</AppText>

                        {/* Actions */}
                        <View style={styles.reviewActions}>
                          <TouchableOpacity
                            style={styles.likeButton}
                            onPress={() => handleLikeReview(review.id)}
                            activeOpacity={0.7}
                          >
                            <ThumbsUp
                              size={16}
                              color={review.isLiked ? '#7928CA' : colors.text.secondary}
                              fill={review.isLiked ? '#7928CA' : 'transparent'}
                            />
                            <AppText
                              variant="small"
                              style={[
                                styles.likeText,
                                review.isLiked && styles.likeTextActive,
                              ]}
                            >
                              {review.likes}
                            </AppText>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Write Review Section - Conditional */}
                {showWriteReview && (
                  <View style={styles.writeReviewSection}>
                    <View style={styles.writeReviewHeader}>
                      <AppText style={[styles.sectionTitle, { marginBottom: 0 }]}>Leave a Review</AppText>
                      <TouchableOpacity
                        onPress={() => setShowWriteReview(false)}
                        style={styles.cancelButton}
                        activeOpacity={0.7}
                      >
                        <X size={20} color={colors.text.secondary} />
                      </TouchableOpacity>
                    </View>

                    {/* Star Rating Input */}
                    <View style={styles.ratingInput}>
                      <AppText variant="small" color="secondary" style={styles.inputLabel}>
                        Your Rating
                      </AppText>
                      {renderStarRating(rating, setRating)}
                    </View>

                    {/* Comment Input */}
                    <View style={styles.commentInput}>
                      <AppText variant="small" color="secondary" style={styles.inputLabel}>
                        Your Review
                      </AppText>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Share your thoughts about this product..."
                        placeholderTextColor={colors.text.secondary}
                        value={comment}
                        onChangeText={setComment}
                        multiline
                        numberOfLines={4}
                        textAlignVertical="top"
                        maxLength={500}
                      />
                      <AppText variant="tiny" color="secondary" style={styles.charCount}>
                        {comment.length}/500
                      </AppText>
                    </View>

                    {/* Submit Button */}
                    <TouchableOpacity
                      style={[
                        styles.submitButton,
                        (!rating || !comment.trim() || isSubmitting) && styles.submitButtonDisabled,
                      ]}
                      onPress={handleSubmitReview}
                      disabled={!rating || !comment.trim() || isSubmitting}
                      activeOpacity={0.8}
                    >
                      <LinearGradient
                        colors={
                          !rating || !comment.trim() || isSubmitting
                            ? ['#D1D5DB', '#D1D5DB']
                            : ['#7928CA', '#FF0080']
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.submitButtonGradient}
                      >
                        <AppText style={styles.submitButtonText}>
                          {isSubmitting ? 'Submitting...' : 'Submit Review'}
                        </AppText>
                        <Send size={16} color="white" />
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>
                )}

                {reviews.length === 0 && (
                  <View style={styles.emptyState}>
                    <Star size={48} color={colors.text.secondary} />
                    <AppText color="secondary" style={styles.emptyText}>
                      No reviews yet. Be the first to review!
                    </AppText>
                  </View>
                )}
              </ScrollView>

              {/* Floating Compose Button */}
              {!showWriteReview && (
                <TouchableOpacity
                  style={styles.composeButton}
                  onPress={() => setShowWriteReview(true)}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={['#7928CA', '#FF0080']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.composeButtonGradient}
                  >
                    <Edit3 size={24} color="white" />
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  overlayTouchable: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: SHEET_HEIGHT,
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 10,
  },
  handleArea: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 12,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.text.secondary,
    borderRadius: 2,
    opacity: 0.3,
  },
  sheetContent: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  headerRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  headerAverageRating: {
    fontSize: 42,
    fontWeight: '700',
    color: '#7928CA',
    lineHeight: 50,
  },
  headerRatingInfo: {
    justifyContent: 'center',
  },
  closeButton: {
    padding: 8,
  },
  reviewCount: {
    marginTop: 4,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  writeReviewSection: {
    padding: 20,
    borderBottomWidth: 8,
    borderBottomColor: colors.background.off,
  },
  writeReviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  cancelButton: {
    padding: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 16,
  },
  ratingInput: {
    marginBottom: 20,
  },
  inputLabel: {
    marginBottom: 8,
  },
  starContainer: {
    flexDirection: 'row',
    gap: 8,
  },
  commentInput: {
    marginBottom: 16,
  },
  textInput: {
    backgroundColor: colors.background.off,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: colors.text.primary,
    minHeight: 100,
    marginTop: 8,
  },
  charCount: {
    textAlign: 'right',
    marginTop: 4,
  },
  submitButton: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  submitButtonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '700',
  },
  reviewsList: {
    padding: 20,
  },
  reviewItem: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  reviewUser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  userAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reviewUserInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  reviewComment: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.primary,
    marginBottom: 12,
  },
  reviewActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  likeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: colors.background.off,
  },
  likeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  likeTextActive: {
    color: '#7928CA',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    marginTop: 16,
    textAlign: 'center',
  },
  composeButton: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  composeButtonGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
