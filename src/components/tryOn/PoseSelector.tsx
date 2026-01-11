/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Sparkles } from 'lucide-react-native';

// Available poses from Gemini virtual try-on system
const POSES = [
  'Standing, hands on hips',
  'Walking towards camera',
  'Leaning against a wall',
  'Sitting on a stool',
  'Jumping in the air',
  'Side profile view',
  'Arms crossed',
  'Hand in pocket, casual stance',
  'Looking over shoulder',
  'Dynamic contrapposto pose',
  'Power stance, feet shoulder-width apart',
  'Candid laughing, looking away from camera',
];

interface PoseSelectorProps {
  currentPose: string;
  onSelectPose: (pose: string) => void;
  isLoading: boolean;
  visible: boolean; // Only enable when garment + result exists
}

const PoseSelector: React.FC<PoseSelectorProps> = ({
  currentPose,
  onSelectPose,
  isLoading,
  visible,
}) => {
  const isDisabled = isLoading || !visible;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Sparkles size={18} color="#6B7280" />
        <Text style={styles.headerText}>Pose</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.poseList}
      >
        {POSES.map((pose) => {
          const isActive = visible && pose === currentPose;
          return (
            <TouchableOpacity
              key={pose}
              onPress={() => onSelectPose(pose)}
              disabled={isDisabled || pose === currentPose}
              style={[
                styles.poseChip,
                isActive && styles.poseChipActive,
                isDisabled && !isActive && styles.poseChipDisabled,
              ]}
            >
              <Text
                style={[
                  styles.poseChipText,
                  isActive && styles.poseChipTextActive,
                ]}
                numberOfLines={1}
              >
                {pose}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {!visible && (
        <Text style={styles.helperText}>
          Generate a try-on result to adjust poses.
        </Text>
      )}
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
  },
  poseList: {
    paddingBottom: 4,
    gap: 8,
  },
  poseChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    marginRight: 8,
  },
  poseChipActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderColor: '#3B82F6',
  },
  poseChipDisabled: {
    opacity: 0.45,
  },
  poseChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#4B5563',
  },
  poseChipTextActive: {
    color: '#1D4ED8',
  },
  helperText: {
    marginTop: 8,
    fontSize: 12,
    color: '#6B7280',
  },
});

export default PoseSelector;
