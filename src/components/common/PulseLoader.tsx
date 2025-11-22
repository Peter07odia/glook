import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  withRepeat,
  withTiming,
  useAnimatedStyle,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

interface PulseLoaderProps {
  size?: number;
  shape?: 'circle' | 'square' | 'diamond' | 'heart' | 'hexagon' | 'star';
  colors?: [string, string];
  text?: string;
  style?: StyleProp<ViewStyle>;
}

const PulseLoader: React.FC<PulseLoaderProps> = ({
  size = 60,
  shape = 'circle',
  colors = ['#E11D48', '#F97316'],
  text = 'Loading...',
  style,
}) => {
  const scale = useSharedValue(0.8);
  const opacity = useSharedValue(0.3);

  React.useEffect(() => {
    scale.value = withRepeat(
      withTiming(1.2, {
        duration: 1000,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
    
    opacity.value = withRepeat(
      withTiming(0.8, {
        duration: 1000,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const getShapeStyle = () => {
    const baseStyle = {
      width: size,
      height: size,
    };

    switch (shape) {
      case 'circle':
        return {
          ...baseStyle,
          borderRadius: size / 2,
        };
      
      case 'square':
        return {
          ...baseStyle,
          borderRadius: size * 0.15,
        };
      
      case 'diamond':
        return {
          ...baseStyle,
          borderRadius: size * 0.1,
          transform: [{ rotate: '45deg' }],
        };
      
      case 'heart':
        return {
          ...baseStyle,
          borderTopLeftRadius: size / 2,
          borderTopRightRadius: size / 2,
          borderBottomLeftRadius: size * 0.1,
          borderBottomRightRadius: size * 0.1,
          transform: [{ rotate: '-45deg' }],
        };
      
      case 'hexagon':
        return {
          ...baseStyle,
          borderRadius: size * 0.2,
          transform: [{ rotate: '30deg' }],
        };
      
      case 'star':
        return {
          ...baseStyle,
          borderRadius: size * 0.3,
          transform: [{ rotate: '0deg' }],
        };
      
      default:
        return baseStyle;
    }
  };

  const renderShape = () => {
    if (shape === 'heart') {
      return (
        <Animated.View style={[animatedStyle, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={styles.heartContainer}>
            <LinearGradient
              colors={colors}
              style={[
                styles.heartLeft,
                {
                  width: size * 0.5,
                  height: size * 0.8,
                  borderRadius: size * 0.25,
                }
              ]}
            />
            <LinearGradient
              colors={colors}
              style={[
                styles.heartRight,
                {
                  width: size * 0.5,
                  height: size * 0.8,
                  borderRadius: size * 0.25,
                }
              ]}
            />
            <LinearGradient
              colors={colors}
              style={[
                styles.heartBottom,
                {
                  width: size * 0.7,
                  height: size * 0.7,
                  borderRadius: size * 0.1,
                  transform: [{ rotate: '45deg' }],
                }
              ]}
            />
          </View>
        </Animated.View>
      );
    }

    if (shape === 'star') {
      return (
        <Animated.View style={[animatedStyle, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={styles.starContainer}>
            {/* Star shape using multiple triangular elements */}
            {[0, 72, 144, 216, 288].map((rotation, index) => (
              <LinearGradient
                key={index}
                colors={colors}
                style={[
                  styles.starPoint,
                  {
                    width: size * 0.3,
                    height: size * 0.6,
                    borderRadius: size * 0.05,
                    transform: [{ rotate: `${rotation}deg` }],
                  }
                ]}
              />
            ))}
          </View>
        </Animated.View>
      );
    }

    return (
      <Animated.View style={animatedStyle}>
        <LinearGradient
          colors={colors}
          style={getShapeStyle()}
        />
      </Animated.View>
    );
  };

  return (
    <View style={[styles.container, style]}>
      <View style={styles.loaderContainer}>
        {renderShape()}
      </View>
      {text && (
        <Animated.Text 
          style={[
            styles.text,
            animatedStyle,
          ]}
        >
          {text}
        </Animated.Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  loaderContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6B7280',
    letterSpacing: 0.5,
  },
  heartContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartLeft: {
    position: 'absolute',
    left: -10,
    top: 0,
  },
  heartRight: {
    position: 'absolute',
    right: -10,
    top: 0,
  },
  heartBottom: {
    position: 'absolute',
    bottom: -15,
  },
  starContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  starPoint: {
    position: 'absolute',
  },
});

// Demo component showing all shapes
export const PulseLoaderDemo: React.FC = () => {
  return (
    <View style={demoStyles.container}>
      <View style={demoStyles.grid}>
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Circle</Text>
          <PulseLoader shape="circle" colors={['#E11D48', '#F97316']} text="Loading styles..." />
        </View>
        
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Square</Text>
          <PulseLoader shape="square" colors={['#7C3AED', '#EC4899']} text="Fetching trends..." />
        </View>
        
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Diamond</Text>
          <PulseLoader shape="diamond" colors={['#059669', '#10B981']} text="Loading collection..." />
        </View>
        
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Heart</Text>
          <PulseLoader shape="heart" colors={['#DC2626', '#EF4444']} text="Finding favorites..." />
        </View>
        
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Hexagon</Text>
          <PulseLoader shape="hexagon" colors={['#D946EF', '#A855F7']} text="Creating magic..." />
        </View>
        
        <View style={demoStyles.card}>
          <Text style={demoStyles.title}>Star</Text>
          <PulseLoader shape="star" colors={['#F59E0B', '#FBBF24']} text="Shining bright..." />
        </View>
      </View>
    </View>
  );
};

const demoStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAFA',
    padding: 20,
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 20,
  },
  card: {
    width: '45%',
    minWidth: 150,
    padding: 20,
    backgroundColor: 'white',
    borderRadius: 12,
    alignItems: 'center',
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
});

export default PulseLoader;
