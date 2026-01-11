import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Dimensions
} from 'react-native';
import { RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { AppText, Heading } from '../ui/Typography';
import { colors } from '../../constants/colors';
import { BlurView } from 'expo-blur';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

interface TryOnCanvasProps {
  displayImageUrl: string | null;
  onStartOver: () => void;
  isLoading: boolean;
  loadingMessage: string;
  onSelectPose?: (pose: string) => void;
  onSelectScene?: (scene: string) => void;
  poseOptions?: string[];
  sceneOptions?: string[];
  currentPose?: string;
  currentScene?: string;
}

export default function TryOnCanvas({
  displayImageUrl,
  onStartOver,
  isLoading,
  loadingMessage,
  onSelectPose,
  onSelectScene,
  poseOptions = [],
  sceneOptions = [],
  currentPose = '',
  currentScene = ''
}: TryOnCanvasProps) {
  const [showPoseMenu, setShowPoseMenu] = useState(false);
  const [showSceneMenu, setShowSceneMenu] = useState(false);

  const handlePreviousPose = () => {
    if (isLoading || !onSelectPose || poseOptions.length === 0) return;
    const currentIndex = poseOptions.indexOf(currentPose);
    const prevIndex = (currentIndex - 1 + poseOptions.length) % poseOptions.length;
    onSelectPose(poseOptions[prevIndex]);
  };

  const handleNextPose = () => {
    if (isLoading || !onSelectPose || poseOptions.length === 0) return;
    const currentIndex = poseOptions.indexOf(currentPose);
    const nextIndex = (currentIndex + 1) % poseOptions.length;
    onSelectPose(poseOptions[nextIndex]);
  };

  return (
    <View style={styles.container}>
      {/* Start Over Button */}
      <TouchableOpacity
        style={styles.startOverButton}
        onPress={onStartOver}
        activeOpacity={0.7}
      >
        <RefreshCw size={16} color={colors.text.primary} />
        <AppText style={styles.startOverText}>Start Over</AppText>
      </TouchableOpacity>

      {/* Main Image Display */}
      <View style={styles.imageContainer}>
        {displayImageUrl ? (
          <Image
            source={{ uri: displayImageUrl }}
            style={styles.image}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.placeholder}>
            <ActivityIndicator size="large" color={colors.primary} />
            <AppText style={styles.placeholderText}>Loading Model...</AppText>
          </View>
        )}

        {/* Loading Overlay */}
        {isLoading && (
          <BlurView intensity={80} style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={colors.primary} />
            {loadingMessage && (
              <AppText style={styles.loadingMessage}>{loadingMessage}</AppText>
            )}
          </BlurView>
        )}
      </View>

      {/* Pose Controls - Only show when image is loaded and not loading */}
      {displayImageUrl && !isLoading && poseOptions.length > 0 && (
        <View style={styles.controlsContainer}>
          <TouchableOpacity
            style={styles.navButton}
            onPress={handlePreviousPose}
            disabled={isLoading}
          >
            <ChevronLeft size={24} color={colors.text.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.poseButton}
            onPress={() => setShowPoseMenu(!showPoseMenu)}
          >
            <AppText style={styles.poseButtonText}>
              {currentPose || 'Select Pose'}
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navButton}
            onPress={handleNextPose}
            disabled={isLoading}
          >
            <ChevronRight size={24} color={colors.text.primary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Pose Selection Menu */}
      {showPoseMenu && poseOptions.length > 0 && (
        <View style={styles.menuContainer}>
          <ScrollView
            style={styles.menu}
            contentContainerStyle={styles.menuContent}
            showsVerticalScrollIndicator={false}
          >
            <Heading style={styles.menuTitle}>Select Pose</Heading>
            {poseOptions.map((pose, index) => (
              <TouchableOpacity
                key={index}
                style={[
                  styles.menuItem,
                  currentPose === pose && styles.menuItemActive
                ]}
                onPress={() => {
                  if (onSelectPose) {
                    onSelectPose(pose);
                  }
                  setShowPoseMenu(false);
                }}
              >
                <AppText
                  style={StyleSheet.flatten([
                    styles.menuItemText,
                    currentPose === pose && styles.menuItemTextActive
                  ])}
                >
                  {pose}
                </AppText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Scene Selection Menu */}
      {showSceneMenu && sceneOptions.length > 0 && (
        <View style={styles.menuContainer}>
          <ScrollView
            style={styles.menu}
            contentContainerStyle={styles.menuContent}
            showsVerticalScrollIndicator={false}
          >
            <Heading style={styles.menuTitle}>Select Scene</Heading>
            {sceneOptions.map((scene, index) => (
              <TouchableOpacity
                key={index}
                style={[
                  styles.menuItem,
                  currentScene === scene && styles.menuItemActive
                ]}
                onPress={() => {
                  if (onSelectScene) {
                    onSelectScene(scene);
                  }
                  setShowSceneMenu(false);
                }}
              >
                <AppText
                  style={StyleSheet.flatten([
                    styles.menuItemText,
                    currentScene === scene && styles.menuItemTextActive
                  ])}
                >
                  {scene}
                </AppText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
    position: 'relative',
  },
  startOverButton: {
    position: 'absolute',
    top: 20,
    left: 20,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  startOverText: {
    marginLeft: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  imageContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  placeholder: {
    width: Math.min(screenWidth - 32, 400),
    height: Math.min(screenHeight * 0.7, 600),
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: colors.border.light,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    marginTop: 16,
    fontSize: 16,
    color: colors.text.secondary,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    zIndex: 20,
  },
  loadingMessage: {
    marginTop: 16,
    fontSize: 16,
    color: colors.text.primary,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  controlsContainer: {
    position: 'absolute',
    bottom: 24,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    zIndex: 30,
  },
  navButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  poseButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  poseButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  menuContainer: {
    position: 'absolute',
    bottom: 100,
    left: 20,
    right: 20,
    zIndex: 40,
  },
  menu: {
    maxHeight: 300,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  menuContent: {
    padding: 12,
  },
  menuTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  menuItem: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: colors.background.off,
  },
  menuItemActive: {
    backgroundColor: colors.primary,
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
    textAlign: 'center',
  },
  menuItemTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
});
