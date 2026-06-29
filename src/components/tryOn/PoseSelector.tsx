/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ImageSourcePropType } from 'react-native';
import { Sparkles } from 'lucide-react-native';

interface PoseOption {
  name: string;
  image: ImageSourcePropType;
}

/**
 * Default pose for female try-on results. Pre-selected in the pose selector so
 * a female user sees the crossed-leg pose highlighted first. (Male default to
 * follow.)
 */
export const FEMALE_DEFAULT_POSE = 'Confident pose, legs crossed';

/**
 * Default pose for male try-on results. Pre-selected in the pose selector so a
 * male user sees the hand-in-pocket stance highlighted first.
 */
export const MALE_DEFAULT_POSE = 'Hand in pocket, casual stance';

/**
 * Rich text directives sent to Gemini for poses whose short selector label is
 * too terse to render reliably. The selector shows the short name; this map
 * expands it into the explicit description the image model needs. Poses not in
 * this map fall back to their plain name.
 */
export const POSE_PROMPT_DESCRIPTIONS: Record<string, string> = {
  'Confident pose, legs crossed':
    'confident fashion pose, one hand on waist, other arm down naturally, legs crossed in front, elegant posture',
  'Hand in pocket, casual stance':
    'relaxed confident stance, one hand casually in pocket, other arm hanging naturally, weight slightly on one leg, easygoing posture',
};

const POSES: PoseOption[] = [
  { name: FEMALE_DEFAULT_POSE, image: require('../../../assets/poses/Crossed-Leg-Pose.png') },
  { name: 'Standing, hands on hips', image: require('../../../assets/poses/standing-hands-on-hips.png') },
  { name: 'Walking towards camera', image: require('../../../assets/poses/walking-towards-camera.png') },
  { name: 'Leaning against a wall', image: require('../../../assets/poses/leaning-against-a-wall.png') },
  { name: 'Sitting on a stool', image: require('../../../assets/poses/sitting-on-a-stool.png') },
  { name: 'Jumping in the air', image: require('../../../assets/poses/jumping-in-the-air.png') },
  { name: 'Side profile view', image: require('../../../assets/poses/side-profile-view.png') },
  { name: 'Arms crossed', image: require('../../../assets/poses/arm-crossed.png') },
  { name: 'Hand in pocket, casual stance', image: require('../../../assets/poses/hand-in-pocket-casual-stance.png') },
  { name: 'Looking over shoulder', image: require('../../../assets/poses/Looking-over-shoulder.png') },
  { name: 'Dynamic contrapposto pose', image: require('../../../assets/poses/dynamic-contrapposto-pose.png') },
  { name: 'Power stance, feet shoulder-width apart', image: require('../../../assets/poses/power-stance-feet-shoulder-width-apart.png') },
  { name: 'Candid laughing, looking away from camera', image: require('../../../assets/poses/candid-laughing-looking-away-from-camera.png') },
];

interface PoseSelectorProps {
  currentPose: string;
  onSelectPose: (pose: string) => void;
  isLoading: boolean;
  visible: boolean;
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
          const isActive = visible && pose.name === currentPose;
          return (
            <TouchableOpacity
              key={pose.name}
              onPress={() => onSelectPose(pose.name)}
              disabled={isDisabled || pose.name === currentPose}
              style={[
                styles.poseCard,
                isActive && styles.poseCardActive,
                isDisabled && !isActive && styles.poseCardDisabled,
              ]}
              activeOpacity={0.7}
            >
              <View style={[styles.imageContainer, isActive && styles.imageContainerActive]}>
                <Image
                  source={pose.image}
                  style={styles.poseImage}
                  resizeMode="contain"
                  fadeDuration={0}
                />
              </View>
              <Text
                style={[
                  styles.poseLabel,
                  isActive && styles.poseLabelActive,
                ]}
                numberOfLines={2}
              >
                {pose.name}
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
    paddingRight: 12,
  },
  poseCard: {
    width: 108,
    backgroundColor: '#FFFCF6',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E6DED2',
    marginRight: 12,
    overflow: 'hidden',
  },
  poseCardActive: {
    borderColor: '#2F6DF6',
    backgroundColor: '#F7FAFF',
    shadowColor: '#3B82F6',
    shadowOpacity: 0.14,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 14,
    elevation: 4,
  },
  poseCardDisabled: {
    opacity: 0.55,
  },
  imageContainer: {
    height: 130,
    backgroundColor: '#FFFCF6',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  imageContainerActive: {
    backgroundColor: '#F7FAFF',
  },
  poseImage: {
    width: 108,
    height: 130,
  },
  poseLabel: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 14,
    color: '#5F594D',
    paddingHorizontal: 8,
    paddingTop: 2,
    paddingBottom: 10,
    textAlign: 'center',
  },
  poseLabelActive: {
    color: '#1D4ED8',
    fontWeight: '600',
  },
  helperText: {
    marginTop: 8,
    fontSize: 12,
    color: '#6B7280',
  },
});

export default PoseSelector;
