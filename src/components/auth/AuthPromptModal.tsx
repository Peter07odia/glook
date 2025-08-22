import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Image,
} from 'react-native';
import { X, Heart, ShoppingBag, MessageCircle, Shirt } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import AuthScreen from './AuthScreen';

interface AuthPromptModalProps {
  visible: boolean;
  onClose: () => void;
  feature: 'wardrobe' | 'save' | 'chat' | 'tryon' | 'avatar';
  itemTitle?: string;
}

const AuthPromptModal: React.FC<AuthPromptModalProps> = ({
  visible,
  onClose,
  feature,
  itemTitle,
}) => {
  const [showAuthScreen, setShowAuthScreen] = useState(false);

  const getFeatureInfo = () => {
    switch (feature) {
      case 'wardrobe':
        return {
          icon: <ShoppingBag size={48} color={colors.primary} />,
          title: 'Add to Wardrobe',
          description: 'Sign up to save items to your virtual wardrobe and try them on!',
          benefits: ['Save items for virtual try-on', 'Create personalized outfits', 'Track your style preferences']
        };
      case 'save':
        return {
          icon: <Heart size={48} color={colors.primary} />,
          title: 'Save Favorites',
          description: 'Sign up to save your favorite items and never lose track of what you love!',
          benefits: ['Save unlimited favorites', 'Get personalized recommendations', 'Quick access to loved items']
        };
      case 'chat':
        return {
          icon: <MessageCircle size={48} color={colors.primary} />,
          title: 'Chat About Items',
          description: 'Sign up to chat with Emma about specific items and get personalized styling advice!',
          benefits: ['Item-specific styling tips', 'Personalized recommendations', 'Advanced fashion advice']
        };
      case 'tryon':
        return {
          icon: <Shirt size={48} color={colors.primary} />,
          title: 'Virtual Try-On',
          description: 'Sign up to try on items virtually and see how they look on you!',
          benefits: ['Virtual try-on experience', 'See items on your avatar', 'Perfect fit recommendations']
        };
      case 'avatar':
        return {
          icon: <Shirt size={48} color={colors.primary} />,
          title: 'Custom Avatar',
          description: 'Sign up to create your personal avatar and get the best try-on experience!',
          benefits: ['Upload your own photos', 'Personalized avatar creation', 'Accurate fit visualization']
        };
      default:
        return {
          icon: <ShoppingBag size={48} color={colors.primary} />,
          title: 'Sign Up Required',
          description: 'Sign up to unlock this feature!',
          benefits: ['Access premium features', 'Personalized experience', 'Save your preferences']
        };
    }
  };

  const featureInfo = getFeatureInfo();

  if (showAuthScreen) {
    return (
      <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
        <AuthScreen onSkip={onClose} />
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Close Button */}
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <X size={24} color={colors.text.secondary} />
          </TouchableOpacity>

          {/* Feature Icon */}
          <View style={styles.iconContainer}>
            {featureInfo.icon}
          </View>

          {/* Title */}
          <Text style={styles.title}>{featureInfo.title}</Text>

          {/* Item Title (if provided) */}
          {itemTitle && (
            <Text style={styles.itemTitle}>"{itemTitle}"</Text>
          )}

          {/* Description */}
          <Text style={styles.description}>{featureInfo.description}</Text>

          {/* Benefits */}
          <View style={styles.benefitsContainer}>
            {featureInfo.benefits.map((benefit, index) => (
              <View key={index} style={styles.benefitItem}>
                <View style={styles.benefitDot} />
                <Text style={styles.benefitText}>{benefit}</Text>
              </View>
            ))}
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => setShowAuthScreen(true)}
            >
              <Text style={styles.primaryButtonText}>Sign Up Free</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.secondaryButton} onPress={onClose}>
              <Text style={styles.secondaryButtonText}>Maybe Later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    backgroundColor: colors.background.main,
    borderRadius: 20,
    padding: 24,
    maxWidth: 400,
    width: '100%',
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
    zIndex: 10,
  },
  iconContainer: {
    marginTop: 20,
    marginBottom: 16,
    padding: 16,
    borderRadius: 50,
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.primary,
    marginBottom: 12,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  description: {
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  benefitsContainer: {
    alignSelf: 'stretch',
    marginBottom: 24,
  },
  benefitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  benefitDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginRight: 12,
  },
  benefitText: {
    fontSize: 14,
    color: colors.text.secondary,
    flex: 1,
  },
  buttonContainer: {
    alignSelf: 'stretch',
    gap: 12,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '500',
  },
});

export default AuthPromptModal;