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
          gestureEnabled: false, // Disable built-in gestures to prevent conflicts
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
            gestureEnabled: false, // Disable built-in gestures
          }}
        />
      </Stack.Navigator>
      <FeatureTutorial />
    </>
  );
} 