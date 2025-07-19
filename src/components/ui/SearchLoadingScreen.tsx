import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { 
  Search, 
  Sparkles, 
  Filter, 
  Shirt, 
  ShoppingBag,
  Star,
  Eye,
  Zap
} from 'lucide-react-native';
import { AppText } from './Typography';
import { colors } from '../../constants/colors';

const { width, height } = Dimensions.get('window');

interface SearchLoadingScreenProps {
  visible: boolean;
  searchQuery?: string;
  searchType?: 'text' | 'image' | 'internet' | 'smart';
  onLoadingComplete?: () => void;
}

interface LoadingStage {
  id: string;
  message: string;
  icon: React.ReactNode;
  duration: number;
  color: string;
}

const loadingStages: LoadingStage[] = [
  {
    id: 'searching',
    message: 'Searching the web for fashion items...',
    icon: <Search size={24} color={colors.primary} />,
    duration: 1200,
    color: colors.primary,
  },
  {
    id: 'processing',
    message: 'AI processing and filtering results...',
    icon: <Sparkles size={24} color="#FF0080" />,
    duration: 1000,
    color: '#FF0080',
  },
  {
    id: 'ranking',
    message: 'Ranking by fashion relevance...',
    icon: <Star size={24} color="#F59E0B" />,
    duration: 800,
    color: '#F59E0B',
  },
  {
    id: 'optimizing',
    message: 'Optimizing image quality...',
    icon: <Eye size={24} color="#10B981" />,
    duration: 600,
    color: '#10B981',
  },
  {
    id: 'finalizing',
    message: 'Almost ready! Finalizing results...',
    icon: <Zap size={24} color="#8B5CF6" />,
    duration: 400,
    color: '#8B5CF6',
  },
];

const fashionTips = [
  "Pro tip: Try adding color keywords like 'red dress' or 'blue jeans'",
  "💡 Brand names help find specific styles you love",
  "🎨 Style descriptors like 'casual' or 'formal' refine results",
  "✨ Our AI filters out non-fashion content automatically",
  "🛍️ Save items you like to build your personal collection",
  "📱 Use image search to find similar styles",
];

export default function SearchLoadingScreen({
  visible,
  searchQuery,
  searchType = 'text',
  onLoadingComplete,
}: SearchLoadingScreenProps) {
  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [currentTipIndex, setCurrentTipIndex] = useState(0);
  
  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  const currentStage = loadingStages[currentStageIndex];
  const totalDuration = loadingStages.reduce((sum, stage) => sum + stage.duration, 0);

  useEffect(() => {
    if (!visible) {
      fadeAnim.setValue(0);
      progressAnim.setValue(0);
      setCurrentStageIndex(0);
      setCurrentTipIndex(0);
      return;
    }

    // Fade in animation
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();

    // Start background animations
    startBackgroundAnimations();
    
    // Progress through stages
    let accumulatedTime = 0;
    const stageTimeouts: NodeJS.Timeout[] = [];

    loadingStages.forEach((stage, index) => {
      const timeout = setTimeout(() => {
        setCurrentStageIndex(index);
        
        // Update progress
        const progressValue = (accumulatedTime + stage.duration) / totalDuration;
        Animated.timing(progressAnim, {
          toValue: progressValue,
          duration: stage.duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start();

        // Pulse animation for current stage
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start();

      }, accumulatedTime);

      stageTimeouts.push(timeout);
      accumulatedTime += stage.duration;
    });

    // Complete loading
    const completeTimeout = setTimeout(() => {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        onLoadingComplete?.();
      });
    }, totalDuration);

    // Rotate tips every 2 seconds
    const tipInterval = setInterval(() => {
      setCurrentTipIndex((prev) => (prev + 1) % fashionTips.length);
    }, 2000);

    return () => {
      stageTimeouts.forEach(clearTimeout);
      clearTimeout(completeTimeout);
      clearInterval(tipInterval);
    };
  }, [visible]);

  const startBackgroundAnimations = () => {
    // Continuous rotation for search icon
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 3000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    // Floating animation for decorative elements
    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Shimmer effect
    Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 1500,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      })
    ).start();
  };

  const rotateInterpolate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const floatInterpolate = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -10],
  });

  const shimmerInterpolate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-width, width],
  });

  if (!visible) return null;

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      {/* Background overlay */}
      <View style={styles.overlay} />
      
      {/* Main content */}
      <View style={styles.content}>
        {/* Header with search query */}
        <View style={styles.header}>
          <AppText variant="heading" style={styles.searchQuery}>
            {searchQuery ? `"${searchQuery}"` : 'Searching...'}
          </AppText>
          <AppText variant="body" style={styles.searchType}>
            {searchType === 'internet' ? 'Internet Search' : 'Smart Search'}
          </AppText>
        </View>

        {/* Main loading animation */}
        <View style={styles.mainAnimation}>
          {/* Decorative floating elements */}
          <Animated.View style={[
            styles.floatingElement,
            styles.topLeft,
            { transform: [{ translateY: floatInterpolate }] }
          ]}>
            <Shirt size={32} color={colors.primaryLight} />
          </Animated.View>
          
          <Animated.View style={[
            styles.floatingElement,
            styles.topRight,
            { transform: [{ translateY: floatInterpolate }] }
          ]}>
            <ShoppingBag size={28} color={colors.secondary} />
          </Animated.View>

          {/* Central loading icon */}
          <Animated.View style={[
            styles.centralIcon,
            {
              transform: [
                { scale: pulseAnim },
                { rotate: rotateInterpolate }
              ]
            }
          ]}>
            <View style={[styles.iconContainer, { borderColor: currentStage.color }]}>
              {currentStage.icon}
            </View>
          </Animated.View>

          {/* Shimmer effect */}
          <View style={styles.shimmerContainer}>
            <Animated.View style={[
              styles.shimmer,
              {
                transform: [{ translateX: shimmerInterpolate }]
              }
            ]} />
          </View>
        </View>

        {/* Progress bar */}
        <View style={styles.progressContainer}>
          <View style={styles.progressTrack}>
            <Animated.View style={[
              styles.progressFill,
              {
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
                backgroundColor: currentStage.color,
              }
            ]} />
          </View>
          <AppText variant="small" style={styles.progressText}>
            {Math.round((currentStageIndex + 1) / loadingStages.length * 100)}%
          </AppText>
        </View>

        {/* Current stage message */}
        <View style={styles.messageContainer}>
          <AppText variant="body" style={styles.stageMessage}>
            {currentStage.message}
          </AppText>
        </View>

        {/* Fashion tip */}
        <View style={styles.tipContainer}>
          <AppText variant="small" style={styles.tip}>
            {fashionTips[currentTipIndex]}
          </AppText>
        </View>

        {/* Stage indicators */}
        <View style={styles.stageIndicators}>
          {loadingStages.map((stage, index) => (
            <View
              key={stage.id}
              style={[
                styles.stageIndicator,
                {
                  backgroundColor: index <= currentStageIndex 
                    ? stage.color 
                    : colors.background.off,
                }
              ]}
            />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
  },
  content: {
    width: width * 0.85,
    alignItems: 'center',
    backgroundColor: colors.background.main,
    borderRadius: 24,
    padding: 32,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 10,
    },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  searchQuery: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 4,
  },
  searchType: {
    color: colors.text.secondary,
    fontSize: 14,
  },
  mainAnimation: {
    height: 120,
    width: 120,
    position: 'relative',
    marginBottom: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  floatingElement: {
    position: 'absolute',
    opacity: 0.3,
  },
  topLeft: {
    top: 0,
    left: 0,
  },
  topRight: {
    top: 0,
    right: 0,
  },
  centralIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.main,
  },
  shimmerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderRadius: 60,
  },
  shimmer: {
    width: 60,
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    transform: [{ skewX: '-20deg' }],
  },
  progressContainer: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
    gap: 12,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    backgroundColor: colors.background.off,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '600',
    minWidth: 35,
    textAlign: 'right',
  },
  messageContainer: {
    marginBottom: 20,
  },
  stageMessage: {
    color: colors.text.primary,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '500',
  },
  tipContainer: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  tip: {
    color: colors.text.secondary,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  stageIndicators: {
    flexDirection: 'row',
    gap: 8,
  },
  stageIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
});