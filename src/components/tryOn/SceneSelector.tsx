/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ImageSourcePropType } from 'react-native';
import { MapPin } from 'lucide-react-native';

interface SceneOption {
  name: string;
  image: ImageSourcePropType;
}

const SCENES: SceneOption[] = [
  { name: 'Neutral Studio', image: require('../../../assets/scenes/neutral-studio.png') },
  { name: 'Sunlit Loft Apartment', image: require('../../../assets/scenes/sunlit-loft-apartment.png') },
  { name: 'Chic Boutique Fitting Room', image: require('../../../assets/scenes/chic-boutique-fitting-room.png') },
  { name: 'Misty Mountain Morning', image: require('../../../assets/scenes/misty-mountain-morning.png') },
  { name: 'Urban Street', image: require('../../../assets/scenes/urban-street.png') },
  { name: 'Lush Garden', image: require('../../../assets/scenes/lush-garden.png') },
  { name: 'Beach at Sunset', image: require('../../../assets/scenes/beach-at-sunset.png') },
  { name: 'Modern Cafe', image: require('../../../assets/scenes/modern-cafe.png') },
  { name: 'Rooftop Overlooking City', image: require('../../../assets/scenes/rooftop-overlooking-city.png') },
  { name: 'Cozy Library', image: require('../../../assets/scenes/cozy-library.png') },
  { name: 'Neon-lit Alleyway', image: require('../../../assets/scenes/neon-lit-alleyway.png') },
  { name: 'Minimalist Art Gallery', image: require('../../../assets/scenes/minimalist-art-gallery.png') },
  { name: 'Ancient Ruins', image: require('../../../assets/scenes/ancient-ruins.png') },
  { name: 'Futuristic Cityscape', image: require('../../../assets/scenes/futuristic-cityscape.png') },
  { name: 'Quaint European Village', image: require('../../../assets/scenes/quaint-european-village.png') },
  { name: 'Snowy Mountain Peak', image: require('../../../assets/scenes/snowy-mountain-peak.png') },
  { name: 'Rainy Downtown Street at Night', image: require('../../../assets/scenes/rainy-downtown-street-at-night.png') },
  { name: 'Grand Staircase in a Parisian Building', image: require('../../../assets/scenes/grand-staircase-in-a-parisian-building.png') },
  { name: 'Sun-drenched Moroccan Riad', image: require('../../../assets/scenes/sun-drenched-moroccan-riad.png') },
  { name: 'Brutalist Concrete Architecture', image: require('../../../assets/scenes/brutalist-concrete-architecture.png') },
];

interface SceneSelectorProps {
  currentScene: string;
  onSelectScene: (scene: string) => void;
  isLoading: boolean;
}

const SceneSelector: React.FC<SceneSelectorProps> = ({
  currentScene,
  onSelectScene,
  isLoading
}) => {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MapPin size={18} color="#6B7280" />
        <Text style={styles.headerText}>Scene</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sceneRow}
      >
        {SCENES.map((scene) => {
          const isActive = scene.name === currentScene;
          return (
            <TouchableOpacity
              key={scene.name}
              onPress={() => onSelectScene(scene.name)}
              disabled={isLoading || isActive}
              style={[
                styles.sceneCard,
                isActive && styles.sceneCardActive,
                (isLoading && !isActive) && styles.sceneCardDisabled,
              ]}
              activeOpacity={0.7}
            >
              <View style={[styles.imageContainer, isActive && styles.imageContainerActive]}>
                <Image
                  source={scene.image}
                  style={styles.sceneImage}
                  resizeMode="cover"
                />
                {isActive && <View style={styles.activeOverlay} />}
              </View>
              <Text
                style={[
                  styles.sceneLabel,
                  isActive && styles.sceneLabelActive,
                ]}
                numberOfLines={2}
              >
                {scene.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  headerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    fontFamily: 'System',
  },
  sceneCard: {
    width: 140,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
    marginRight: 12,
    overflow: 'hidden',
  },
  sceneCardActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
    shadowColor: '#3B82F6',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  sceneCardDisabled: {
    opacity: 0.5,
  },
  imageContainer: {
    height: 80,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    overflow: 'hidden',
  },
  imageContainerActive: {
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
  },
  sceneImage: {
    width: '100%',
    height: '100%',
  },
  activeOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  sceneLabel: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '500',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  sceneLabelActive: {
    color: '#1D4ED8',
    fontWeight: '600',
  },
  sceneRow: {
    paddingRight: 12,
  },
});

export default SceneSelector;
