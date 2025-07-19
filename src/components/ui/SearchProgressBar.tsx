import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import { 
  Search, 
  Filter, 
  Star, 
  CheckCircle,
  Zap,
  Sparkles
} from 'lucide-react-native';
import { AppText } from './Typography';
import { colors } from '../../constants/colors';

interface ProgressStage {
  id: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  duration: number;
}

const progressStages: ProgressStage[] = [
  {
    id: 'search',
    label: 'Searching',
    icon: <Search size={16} color="white" />,
    color: colors.primary,
    duration: 1500,
  },
  {
    id: 'filter',
    label: 'Filtering',
    icon: <Filter size={16} color="white" />,
    color: '#F59E0B',
    duration: 1200,
  },
  {
    id: 'rank',
    label: 'Ranking',
    icon: <Star size={16} color="white" />,
    color: '#10B981',
  },
  {
    id: 'optimize',
    label: 'Optimizing',
    icon: <Sparkles size={16} color="white" />,
    color: '#8B5CF6',
    duration: 800,
  },
  {
    id: 'complete',
    label: 'Complete',
    icon: <CheckCircle size={16} color="white" />,
    color: colors.success,
    duration: 500,
  },
];

interface SearchProgressBarProps {
  visible?: boolean;
  currentStage?: number;
  progress?: number; // 0 to 1
  autoProgress?: boolean;
  totalDuration?: number;
  onComplete?: () => void;
  compact?: boolean;
}

export default function SearchProgressBar({
  visible = true,
  currentStage = 0,
  progress = 0,
  autoProgress = false,
  totalDuration = 4000,
  onComplete,
  compact = false,
}: SearchProgressBarProps) {
  const progressAnim = useRef(new Animated.Value(0)).current;
  const stageAnimations = useRef(
    progressStages.map(() => new Animated.Value(0))
  ).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      progressAnim.setValue(0);
      stageAnimations.forEach(anim => anim.setValue(0));
      return;
    }

    if (autoProgress) {
      startAutoProgress();
    } else {
      // Manual progress control
      Animated.timing(progressAnim, {
        toValue: progress,
        duration: 300,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }).start();

      updateStageAnimations();
    }
  }, [visible, progress, currentStage, autoProgress]);

  const startAutoProgress = () => {
    let elapsedTime = 0;
    const stageTimeouts: NodeJS.Timeout[] = [];

    progressStages.forEach((stage, index) => {
      const stageDuration = stage.duration || totalDuration / progressStages.length;
      
      const timeout = setTimeout(() => {
        // Animate to this stage
        Animated.parallel([
          Animated.timing(progressAnim, {
            toValue: (index + 1) / progressStages.length,
            duration: stageDuration,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(stageAnimations[index], {
            toValue: 1,
            duration: 300,
            useNativeDriver: true,
          }),
        ]).start();

        // Pulse animation for current stage
        if (index < progressStages.length - 1) {
          startPulseAnimation();
        }

      }, elapsedTime);

      stageTimeouts.push(timeout);
      elapsedTime += stageDuration;
    });

    // Complete callback
    const completeTimeout = setTimeout(() => {
      startGlowAnimation();
      onComplete?.();
    }, elapsedTime);

    return () => {
      stageTimeouts.forEach(clearTimeout);
      clearTimeout(completeTimeout);
    };
  };

  const updateStageAnimations = () => {
    stageAnimations.forEach((anim, index) => {
      const shouldBeActive = index <= currentStage;
      Animated.timing(anim, {
        toValue: shouldBeActive ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    });
  };

  const startPulseAnimation = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.1,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  const startGlowAnimation = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  if (!visible) return null;

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {/* Progress Bar Track */}
      <View style={[styles.progressTrack, compact && styles.compactTrack]}>
        <Animated.View
          style={[
            styles.progressFill,
            compact && styles.compactFill,
            {
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
        
        {/* Glow effect when complete */}
        <Animated.View
          style={[
            styles.progressGlow,
            {
              opacity: glowAnim,
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>

      {/* Stage Indicators */}
      {!compact && (
        <View style={styles.stagesContainer}>
          {progressStages.map((stage, index) => {
            const isActive = index <= currentStage;
            const isCurrent = index === currentStage;
            
            return (
              <Animated.View
                key={stage.id}
                style={[
                  styles.stageIndicator,
                  {
                    backgroundColor: isActive ? stage.color : colors.background.off,
                    opacity: stageAnimations[index],
                    transform: isCurrent ? [{ scale: pulseAnim }] : [{ scale: 1 }],
                  },
                ]}
              >
                <View style={styles.stageIcon}>
                  {stage.icon}
                </View>
              </Animated.View>
            );
          })}
        </View>
      )}

      {/* Current Stage Label */}
      {!compact && currentStage < progressStages.length && (
        <View style={styles.labelContainer}>
          <AppText variant="small" style={styles.stageLabel}>
            {progressStages[currentStage]?.label}
          </AppText>
          <AppText variant="tiny" style={styles.progressText}>
            {Math.round(((currentStage + 1) / progressStages.length) * 100)}%
          </AppText>
        </View>
      )}

      {/* Compact Progress Text */}
      {compact && (
        <View style={styles.compactLabelContainer}>
          <AppText variant="tiny" style={styles.compactLabel}>
            {progressStages[currentStage]?.label || 'Loading'}...
          </AppText>
        </View>
      )}
    </View>
  );
}

// Simplified linear progress bar
export function SimpleProgressBar({
  progress = 0,
  color = colors.primary,
  height = 4,
  animated = true,
  showGlow = false,
}: {
  progress: number;
  color?: string;
  height?: number;
  animated?: boolean;
  showGlow?: boolean;
}) {
  const progressAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (animated) {
      Animated.timing(progressAnim, {
        toValue: progress,
        duration: 300,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }).start();
    } else {
      progressAnim.setValue(progress);
    }

    if (showGlow && progress > 0.8) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [progress, animated, showGlow]);

  return (
    <View style={[styles.simpleTrack, { height }]}>
      <Animated.View
        style={[
          styles.simpleFill,
          {
            width: animated 
              ? progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                })
              : `${progress * 100}%`,
            backgroundColor: color,
            height,
          },
        ]}
      />
      
      {showGlow && (
        <Animated.View
          style={[
            styles.simpleGlow,
            {
              opacity: glowAnim,
              width: animated 
                ? progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  })
                : `${progress * 100}%`,
              backgroundColor: color,
              height,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  compactContainer: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.background.off,
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 16,
  },
  compactTrack: {
    height: 4,
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
    position: 'absolute',
    left: 0,
    top: 0,
  },
  compactFill: {
    borderRadius: 2,
  },
  progressGlow: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
    position: 'absolute',
    left: 0,
    top: 0,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 8,
  },
  stagesContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  stageIndicator: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  stageIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  labelContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stageLabel: {
    color: colors.text.primary,
    fontWeight: '500',
  },
  progressText: {
    color: colors.text.secondary,
    fontWeight: '600',
  },
  compactLabelContainer: {
    alignItems: 'center',
  },
  compactLabel: {
    color: colors.text.secondary,
    fontSize: 11,
  },
  simpleTrack: {
    backgroundColor: colors.background.off,
    borderRadius: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  simpleFill: {
    borderRadius: 2,
    position: 'absolute',
    left: 0,
    top: 0,
  },
  simpleGlow: {
    borderRadius: 2,
    position: 'absolute',
    left: 0,
    top: 0,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 4,
  },
});

export { SearchProgressBar };