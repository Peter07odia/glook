import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
} from 'react-native';
import { MessageCircle, Plus, Sparkles } from 'lucide-react-native';
import { colors } from '../../constants/colors';

interface EmptyStateWithAuthProps {
  title: string;
  description: string;
  actionText: string;
  onActionPress: () => void;
  showSecondaryAction?: boolean;
  secondaryActionText?: string;
  onSecondaryActionPress?: () => void;
  icon?: 'chat' | 'plus' | 'sparkles';
}

const EmptyStateWithAuth: React.FC<EmptyStateWithAuthProps> = ({
  title,
  description,
  actionText,
  onActionPress,
  showSecondaryAction = false,
  secondaryActionText,
  onSecondaryActionPress,
  icon = 'plus',
}) => {
  const getIcon = () => {
    switch (icon) {
      case 'chat':
        return <MessageCircle size={64} color={colors.text.secondary} />;
      case 'sparkles':
        return <Sparkles size={64} color={colors.text.secondary} />;
      case 'plus':
      default:
        return <Plus size={64} color={colors.text.secondary} />;
    }
  };

  return (
    <View style={styles.container}>
      {/* Icon */}
      <View style={styles.iconContainer}>
        {getIcon()}
      </View>

      {/* Title */}
      <Text style={styles.title}>{title}</Text>

      {/* Description */}
      <Text style={styles.description}>{description}</Text>

      {/* Primary Action Button */}
      <TouchableOpacity style={styles.primaryButton} onPress={onActionPress}>
        <Text style={styles.primaryButtonText}>{actionText}</Text>
      </TouchableOpacity>

      {/* Secondary Action Button (Optional) */}
      {showSecondaryAction && secondaryActionText && onSecondaryActionPress && (
        <TouchableOpacity 
          style={styles.secondaryButton} 
          onPress={onSecondaryActionPress}
        >
          <Text style={styles.secondaryButtonText}>{secondaryActionText}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    backgroundColor: colors.background.main,
  },
  iconContainer: {
    padding: 24,
    borderRadius: 60,
    backgroundColor: colors.background.off,
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 12,
  },
  description: {
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 32,
    maxWidth: 300,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
    minWidth: 200,
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '500',
  },
});

export default EmptyStateWithAuth;