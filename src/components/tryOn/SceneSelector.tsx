/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { MapPin } from 'lucide-react-native';

// Available scenes from Gemini virtual try-on system
const SCENES = [
  "Neutral Studio",
  "Sunlit Loft Apartment",
  "Chic Boutique Fitting Room",
  "Misty Mountain Morning",
  "Urban Street",
  "Lush Garden",
  "Beach at Sunset",
  "Modern Cafe",
  "Rooftop Overlooking City",
  "Cozy Library",
  "Neon-lit Alleyway",
  "Minimalist Art Gallery",
  "Ancient Ruins",
  "Futuristic Cityscape",
  "Quaint European Village",
  "Snowy Mountain Peak",
  "Rainy Downtown Street at Night",
  "Grand Staircase in a Parisian Building",
  "Sun-drenched Moroccan Riad",
  "Brutalist Concrete Architecture",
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
          const isActive = scene === currentScene;
          return (
            <TouchableOpacity
              key={scene}
              onPress={() => onSelectScene(scene)}
              disabled={isLoading || isActive}
              style={[
                styles.sceneCard,
                isActive && styles.sceneCardActive,
                (isLoading && !isActive) && styles.sceneCardDisabled,
              ]}
            >
              <View style={styles.scenePreview}>
                <Text style={styles.scenePreviewText}>
                  {scene.split(' ')[0]}
                </Text>
              </View>
              <Text
                style={[
                  styles.sceneLabel,
                  isActive && styles.sceneLabelActive,
                ]}
                numberOfLines={2}
              >
                {scene}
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
    padding: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    marginRight: 12,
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
  scenePreview: {
    height: 64,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
    marginBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scenePreviewText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  sceneLabel: {
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '500',
  },
  sceneLabelActive: {
    color: '#1D4ED8',
  },
  sceneRow: {
    paddingRight: 12,
  },
});

export default SceneSelector;
