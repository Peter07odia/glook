import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { TabNavigator } from './TabNavigator';
import SearchScreen from '../components/screens/SearchScreen';
import FeatureTutorial from '../components/tutorial/FeatureTutorial';
import { RootStackParamList } from '../types/navigation';

const Stack = createStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          gestureEnabled: false, // Main (the tabs) never swipes back; screens opt in
        }}
      >
        <Stack.Screen
          name="Main"
          component={TabNavigator}
        />
        <Stack.Screen
          name="SearchScreen"
          component={SearchScreen}
          options={{
            headerShown: false,
            // Swipe right from the left edge goes back; only the edge, so the
            // results' horizontal rows keep working.
            gestureEnabled: true,
            gestureDirection: 'horizontal',
            gestureResponseDistance: 24,
          }}
        />
      </Stack.Navigator>
      <FeatureTutorial />
    </>
  );
} 