/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ImageSourcePropType } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { TRYON_SCENE_CATALOG } from '../../../shared/tryOnSceneCatalog';

interface SceneOption {
  id: string;
  name: string;
  image: ImageSourcePropType;
}

const SCENE_THUMBNAILS: Record<string, ImageSourcePropType> = {
  'neutral-studio': require('../../../assets/scenes/neutral-studio.png'),
  'soho-street': require('../../../assets/scenes/soho-street.png'),
  'paris-cafe': require('../../../assets/scenes/paris-cafe.png'),
  'dumbo-cobblestone': require('../../../assets/scenes/dumbo-cobblestone.png'),
  'hotel-staircase': require('../../../assets/scenes/hotel-staircase.png'),
  'boutique-street': require('../../../assets/scenes/boutique-street.png'),
  'private-jet': require('../../../assets/scenes/private-jet.png'),
  'santorini-steps': require('../../../assets/scenes/santorini-steps.png'),
  'beach-boardwalk': require('../../../assets/scenes/beach-boardwalk.png'),
  'amalfi-terrace': require('../../../assets/scenes/amalfi-terrace.png'),
  'desert-palms': require('../../../assets/scenes/desert-palms.png'),
  'flower-field': require('../../../assets/scenes/flower-field.png'),
  'neon-crossing': require('../../../assets/scenes/neon-crossing.png'),
  'rooftop-bar': require('../../../assets/scenes/rooftop-bar.png'),
  'museum-steps': require('../../../assets/scenes/museum-steps.png'),
};

const SCENES: SceneOption[] = TRYON_SCENE_CATALOG.map((scene) => ({
  id: scene.id,
  name: scene.name,
  image: SCENE_THUMBNAILS[scene.id],
}));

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
          const isActive = scene.id === currentScene;
          return (
            <TouchableOpacity
              key={scene.id}
              onPress={() => onSelectScene(scene.id)}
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
