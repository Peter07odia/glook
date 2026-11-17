import React, { useRef, useEffect } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, AppState, Image, Platform, View, Text, StyleSheet } from 'react-native';
import {
  MessageCircle,
  Shirt,
  Sparkles,
  User,
} from 'lucide-react-native';

import { RootTabParamList } from '../types/navigation';
import { colors } from '../constants/colors';
import { haptics } from '../lib/haptics';
import { useTryOnContext } from '../contexts/TryOnContext';
import { LiquidGlassProvider, useLiquidGlassPreferences } from '../components/ui/LiquidGlass';
import { FloatingGlassTabBar } from './FloatingGlassTabBar';
import { floatingTabClearance } from './floatingTabGeometry';
import { createNativeTabsNavigator } from './NativeTabsNavigator';

// Import screens
import VirtualChangingRoomScreen from '../components/screens/VirtualChangingRoomScreen';
import AIChatStylistScreen from '../components/screens/AIChatStylistScreen';
import WardrobeScreen from '../components/screens/WardrobeScreen';
import ProfileScreen from '../components/screens/ProfileScreen';
import DiscoverScreen from '../components/screens/DiscoverScreen';

const Tab = createBottomTabNavigator<RootTabParamList>();
const NativeTab = createNativeTabsNavigator<RootTabParamList>();
const wardrobeTabIcon = require('../../assets/wardrobe-tab-icon.png');
const nativeWardrobeIcon = {
  // A simple outline with matching @2x/@3x pixels stays legible under the lens.
  templateSource: Image.resolveAssetSource(require('../../assets/icons/wardrobe-tab.png')),
};

// Animated Try On Icon Component
const AnimatedTryOnIcon = ({ color, size, focused }: { color: string; size: number; focused: boolean }) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const { reduceMotion } = useLiquidGlassPreferences();

  useEffect(() => {
    if (focused && !reduceMotion) {
      // Pulse animation when focused on Try On tab
      const pulseAnimation = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      const updatePlayback = (state: string) => {
        pulseAnimation.stop();
        pulseAnimation.reset();
        pulseAnim.setValue(1);
        if (state === 'active') pulseAnimation.start();
      };
      updatePlayback(AppState.currentState);
      const listener = AppState.addEventListener('change', updatePlayback);

      return () => {
        listener.remove();
        pulseAnimation.stop();
        pulseAnim.setValue(1);
      };
    }
  }, [focused, pulseAnim, reduceMotion]);

  return (
    <Animated.View style={{ 
      transform: [
        { scale: focused ? pulseAnim : 1 }
      ] 
    }}>
      <Shirt 
        color={focused ? colors.primary : color} 
        size={focused ? 28 : size}
      />
    </Animated.View>
  );
};

const WardrobeTabIcon = ({ focused }: { focused: boolean }) => (
  <View style={styles.wardrobeIconFrame}>
    <Image
      source={wardrobeTabIcon}
      style={[
        styles.wardrobeIconImage,
        {
          width: focused ? 28 : 25,
          height: focused ? 28 : 25,
          tintColor: colors.primary,
        },
      ]}
      resizeMode="contain"
    />
  </View>
);

// Profile Icon with Badge Component
const ProfileIconWithBadge = ({ color, size, focused }: { color: string; size: number; focused: boolean }) => {
  const { showProfileBadge, profileBadgeCount } = useTryOnContext();

  // Show try-on badge if there are try-on results
  const showIndicator = showProfileBadge && profileBadgeCount > 0;
  const indicatorText = profileBadgeCount.toString();

  return (
    <View style={styles.iconContainer}>
      <User
        color={focused ? colors.primary : colors.text.secondary}
        size={focused ? 26 : 24}
      />
      {showIndicator && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {indicatorText}
          </Text>
        </View>
      )}
    </View>
  );
};

export function TabNavigator() {
  return <LiquidGlassProvider>{Platform.OS === 'ios' ? <NativeMainTabs /> : <MainTabs />}</LiquidGlassProvider>;
}

function NativeMainTabs() {
  const { showProfileBadge, profileBadgeCount } = useTryOnContext();
  return (
    <NativeTab.Navigator
      screenListeners={({ navigation }) => ({
        tabPress: () => { if (!navigation.isFocused()) haptics.tick(); },
      })}
    >
      <NativeTab.Screen name="Discover" component={DiscoverScreen}
        options={{ tabBarLabel: 'Discover', nativeIcon: { sfSymbolName: 'sparkles' } }} />
      <NativeTab.Screen name="Search" component={AIChatStylistScreen}
        options={{ tabBarLabel: 'Chat', nativeIcon: { sfSymbolName: 'bubble.left' } }} />
      <NativeTab.Screen name="TryOn" component={VirtualChangingRoomScreen}
        options={{ tabBarLabel: 'Try On', nativeIcon: { sfSymbolName: 'tshirt' } }} />
      <NativeTab.Screen name="Wardrobe" component={WardrobeScreen}
        options={{ tabBarLabel: 'Wardrobe', nativeIcon: nativeWardrobeIcon }} />
      <NativeTab.Screen name="Profile" component={ProfileScreen}
        options={{ tabBarLabel: 'Profile', nativeIcon: { sfSymbolName: 'person' },
          tabBarBadge: showProfileBadge && profileBadgeCount > 0 ? profileBadgeCount : undefined }} />
    </NativeTab.Navigator>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();
  
  return (
    <Tab.Navigator
      tabBar={props => <FloatingGlassTabBar {...props} />}
      // A tick when the tab actually changes (not when tapping the open tab).
      screenListeners={({ navigation }) => ({
        tabPress: () => {
          if (!navigation.isFocused()) haptics.tick();
        },
      })}
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.text.secondary,
        tabBarStyle: {
          height: floatingTabClearance(insets.bottom, Platform.OS),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 4,
        },
        headerStyle: {
          backgroundColor: colors.background.main,
          borderTopWidth: 1,
          borderBottomColor: colors.background.off,
        },
        headerTitleStyle: {
          color: colors.text.primary,
          fontSize: 18,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="Discover"
        component={DiscoverScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <Sparkles
              color={focused ? colors.primary : colors.text.secondary}
              size={focused ? 26 : 24}
            />
          ),
          headerShown: false,
          tabBarLabel: 'Discover',
        }}
      />
      <Tab.Screen
        name="Search"
        component={AIChatStylistScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <MessageCircle
              color={focused ? colors.primary : colors.text.secondary}
              size={focused ? 26 : 24}
            />
          ),
          headerShown: false,
          tabBarLabel: 'Chat',
        }}
      />
      <Tab.Screen
        name="TryOn"
        component={VirtualChangingRoomScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTryOnIcon color={color} size={size} focused={focused} />
          ),
          headerTitle: 'Virtual Try-On',
          tabBarLabel: 'Try On',
          headerShown: false,
        }}
      />
      <Tab.Screen
        name="Wardrobe"
        component={WardrobeScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <WardrobeTabIcon focused={focused} />
          ),
          headerTitle: 'Your Wardrobe',
          headerShown: false,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <ProfileIconWithBadge color={color} size={size} focused={focused} />
          ),
          headerShown: false,
        }}
      />
    </Tab.Navigator>
  );
}

// Styles for badge
const styles = StyleSheet.create({
  iconContainer: {
    position: 'relative',
  },
  wardrobeIconFrame: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wardrobeIconImage: {
    borderRadius: 5,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -6,
    backgroundColor: '#FF3B30',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
  },
}); 
