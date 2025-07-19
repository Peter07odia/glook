import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import { 
  Lightbulb, 
  Heart, 
  Sparkles, 
  Star,
  Search,
  Palette,
  ShoppingBag,
  Camera,
  Filter
} from 'lucide-react-native';
import { AppText } from './Typography';
import { colors } from '../../constants/colors';

interface LoadingMessage {
  id: string;
  text: string;
  icon: React.ReactNode;
  category: 'tip' | 'fact' | 'feature';
}

const loadingMessages: LoadingMessage[] = [
  // Tips
  {
    id: 'tip-1',
    text: "💡 Try adding color keywords like 'red dress' or 'blue jeans' for better results",
    icon: <Palette size={16} color={colors.primary} />,
    category: 'tip',
  },
  {
    id: 'tip-2',
    text: "🎯 Brand names help find specific styles you love",
    icon: <Star size={16} color={colors.primary} />,
    category: 'tip',
  },
  {
    id: 'tip-3',
    text: "✨ Style descriptors like 'casual' or 'formal' refine your search",
    icon: <Filter size={16} color={colors.primary} />,
    category: 'tip',
  },
  {
    id: 'tip-4',
    text: "📱 Use image search to find items similar to what you see",
    icon: <Camera size={16} color={colors.primary} />,
    category: 'tip',
  },
  {
    id: 'tip-5',
    text: "🛍️ Save items you like to build your personal collection",
    icon: <Heart size={16} color={colors.secondary} />,
    category: 'tip',
  },
  
  // Fashion Facts
  {
    id: 'fact-1',
    text: "🌟 Our AI filters out non-fashion content automatically",
    icon: <Sparkles size={16} color="#F59E0B" />,
    category: 'fact',
  },
  {
    id: 'fact-2',
    text: "🔍 We search across multiple fashion retailers for the best selection",
    icon: <Search size={16} color="#10B981" />,
    category: 'fact',
  },
  {
    id: 'fact-3',
    text: "⚡ Results are ranked by fashion relevance and quality",
    icon: <Star size={16} color="#8B5CF6" />,
    category: 'fact',
  },
  {
    id: 'fact-4',
    text: "🎨 Color matching helps you coordinate your wardrobe",
    icon: <Palette size={16} color="#EC4899" />,
    category: 'fact',
  },
  
  // Features
  {
    id: 'feature-1',
    text: "👗 Try our virtual fitting room with any item you find",
    icon: <ShoppingBag size={16} color={colors.primary} />,
    category: 'feature',
  },
  {
    id: 'feature-2',
    text: "💫 Get personalized style recommendations",
    icon: <Sparkles size={16} color={colors.secondary} />,
    category: 'feature',
  },
  {
    id: 'feature-3',
    text: "📖 Create mood boards and style collections",
    icon: <Heart size={16} color="#F59E0B" />,
    category: 'feature',
  },
];

interface LoadingMessagesProps {
  visible?: boolean;
  rotationInterval?: number;
  category?: 'tip' | 'fact' | 'feature' | 'all';
  showIcon?: boolean;
}

export default function LoadingMessages({
  visible = true,
  rotationInterval = 2500,
  category = 'all',
  showIcon = true,
}: LoadingMessagesProps) {
  const [currentMessageIndex, setCurrentMessageIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  
  // Filter messages by category
  const filteredMessages = category === 'all' 
    ? loadingMessages 
    : loadingMessages.filter(msg => msg.category === category);
  
  const currentMessage = filteredMessages[currentMessageIndex];

  useEffect(() => {
    if (!visible || filteredMessages.length === 0) return;

    const interval = setInterval(() => {
      // Fade out current message
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: -20,
          duration: 300,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Update message
        setCurrentMessageIndex((prev) => (prev + 1) % filteredMessages.length);
        
        // Reset position and fade in new message
        slideAnim.setValue(20);
        Animated.parallel([
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 400,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 400,
            easing: Easing.out(Easing.back(1.2)),
            useNativeDriver: true,
          }),
        ]).start();
      });
    }, rotationInterval);

    return () => clearInterval(interval);
  }, [visible, filteredMessages.length, rotationInterval]);

  // Reset when category changes
  useEffect(() => {
    setCurrentMessageIndex(0);
    fadeAnim.setValue(1);
    slideAnim.setValue(0);
  }, [category]);

  if (!visible || !currentMessage) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <View style={styles.messageContainer}>
        {showIcon && (
          <View style={styles.iconContainer}>
            {currentMessage.icon}
          </View>
        )}
        
        <View style={styles.textContainer}>
          <AppText variant="small" style={styles.messageText}>
            {currentMessage.text}
          </AppText>
        </View>
      </View>
      
      {/* Category indicator */}
      <View style={[styles.categoryIndicator, getCategoryStyle(currentMessage.category)]} />
      
      {/* Progress dots */}
      <View style={styles.progressDots}>
        {filteredMessages.map((_, index) => (
          <View
            key={index}
            style={[
              styles.dot,
              {
                backgroundColor: index === currentMessageIndex
                  ? getCategoryColor(currentMessage.category)
                  : colors.background.off,
                transform: [
                  {
                    scale: index === currentMessageIndex ? 1.2 : 1,
                  },
                ],
              },
            ]}
          />
        ))}
      </View>
    </Animated.View>
  );
}

function getCategoryColor(category: 'tip' | 'fact' | 'feature'): string {
  switch (category) {
    case 'tip':
      return colors.primary;
    case 'fact':
      return '#10B981';
    case 'feature':
      return colors.secondary;
    default:
      return colors.primary;
  }
}

function getCategoryStyle(category: 'tip' | 'fact' | 'feature') {
  return {
    backgroundColor: getCategoryColor(category),
  };
}

// Compact version for smaller spaces
export function CompactLoadingMessage({
  visible = true,
  rotationInterval = 3000,
}: Pick<LoadingMessagesProps, 'visible' | 'rotationInterval'>) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  
  const compactMessages = [
    "✨ Finding the perfect fashion items...",
    "🎯 AI filtering for quality results...",
    "🌟 Ranking by style relevance...",
    "💫 Almost ready with your matches...",
  ];

  useEffect(() => {
    if (!visible) return;

    const interval = setInterval(() => {
      Animated.sequence([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
      
      setCurrentIndex((prev) => (prev + 1) % compactMessages.length);
    }, rotationInterval);

    return () => clearInterval(interval);
  }, [visible, rotationInterval]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.compactContainer, { opacity: fadeAnim }]}>
      <AppText variant="small" style={styles.compactText}>
        {compactMessages[currentIndex]}
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.background.main,
    borderRadius: 16,
    marginHorizontal: 20,
    marginVertical: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  messageContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconContainer: {
    marginRight: 12,
    padding: 8,
    backgroundColor: colors.background.off,
    borderRadius: 12,
  },
  textContainer: {
    flex: 1,
  },
  messageText: {
    color: colors.text.primary,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  categoryIndicator: {
    width: 40,
    height: 3,
    borderRadius: 1.5,
    marginBottom: 8,
  },
  progressDots: {
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  compactContainer: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
  },
  compactText: {
    color: colors.text.secondary,
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic',
  },
});

export { LoadingMessages };