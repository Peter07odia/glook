import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';

import { colors } from '../../constants/colors';

interface ShouldShowAvatarWelcomeArgs {
  isAuthenticated: boolean;
  avatarsLoaded: boolean;
  avatarCount: number;
  hasSeenPrompt: boolean;
}

// Decision extracted from the screen so the first-run gating is unit-testable.
export function shouldShowAvatarWelcome({
  isAuthenticated,
  avatarsLoaded,
  avatarCount,
  hasSeenPrompt,
}: ShouldShowAvatarWelcomeArgs): boolean {
  return isAuthenticated && avatarsLoaded && avatarCount === 0 && !hasSeenPrompt;
}

interface AvatarWelcomePromptProps {
  visible: boolean;
  onGetStarted: () => void;
  onDismiss: () => void;
}

/**
 * First-run welcome step on the Try On tab. Intentionally contains no pickers,
 * permissions, or async work: launching native UI from a modal that re-renders
 * froze the old inline flow. This only routes to PhotoUploadScreen.
 */
export function AvatarWelcomePrompt({ visible, onGetStarted, onDismiss }: AvatarWelcomePromptProps) {
  return (
    <Modal
      testID="avatar-welcome-modal"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <Sparkles size={28} color={colors.primary} />
          </View>
          <Text style={styles.title}>Create Your Avatar</Text>
          <Text style={styles.body}>
            See yourself in every outfit. Add a few photos and your personal
            try-on avatar is ready in about a minute.
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Get started creating your avatar"
            style={styles.primaryButton}
            activeOpacity={0.85}
            onPress={onGetStarted}
          >
            <Text style={styles.primaryButtonText}>Get Started</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Maybe later"
            style={styles.laterButton}
            activeOpacity={0.7}
            onPress={onDismiss}
          >
            <Text style={styles.laterButtonText}>Later</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.background.main,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 10,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  primaryButton: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  laterButton: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  laterButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
});
