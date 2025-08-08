import { NavigationProp } from '@react-navigation/native';
import { RootStackParamList } from '../types/navigation';

/**
 * Safe navigation utilities that NEVER close the app
 * Always navigate to specific routes instead of using goBack()
 */
export class SafeNavigation {
  /**
   * Navigate from SearchScreen back to DiscoverScreen
   */
  static fromSearchToDiscover(navigation: NavigationProp<RootStackParamList>) {
    try {
      console.log('🔄 SafeNavigation: SearchScreen → DiscoverScreen');
      navigation.navigate('Main');
    } catch (error) {
      console.error('❌ SafeNavigation: Error navigating to Main:', error);
    }
  }

  /**
   * Navigate to the main app (tab navigator)
   */
  static toMainApp(navigation: NavigationProp<RootStackParamList>) {
    try {
      console.log('🔄 SafeNavigation: Navigating to Main app');
      navigation.navigate('Main');
    } catch (error) {
      console.error('❌ SafeNavigation: Error navigating to Main:', error);
    }
  }

  /**
   * Navigate to SearchScreen from any screen
   */
  static toSearchScreen(navigation: NavigationProp<RootStackParamList>) {
    try {
      console.log('🔄 SafeNavigation: Navigating to SearchScreen');
      navigation.navigate('SearchScreen');
    } catch (error) {
      console.error('❌ SafeNavigation: Error navigating to SearchScreen:', error);
    }
  }

  /**
   * Generic safe navigation that always has a fallback
   */
  static safeNavigate(
    navigation: NavigationProp<RootStackParamList>, 
    routeName: keyof RootStackParamList,
    fallbackRoute: keyof RootStackParamList = 'Main'
  ) {
    try {
      console.log(`🔄 SafeNavigation: Navigating to ${routeName}`);
      navigation.navigate(routeName);
    } catch (error) {
      console.error(`❌ SafeNavigation: Error navigating to ${routeName}, falling back to ${fallbackRoute}:`, error);
      try {
        navigation.navigate(fallbackRoute);
      } catch (fallbackError) {
        console.error(`❌ SafeNavigation: Even fallback failed:`, fallbackError);
      }
    }
  }

  /**
   * Reset navigation to main app - nuclear option
   */
  static resetToMain(navigation: NavigationProp<RootStackParamList>) {
    try {
      console.log('🔄 SafeNavigation: Resetting to Main app');
      navigation.reset({
        index: 0,
        routes: [{ name: 'Main' }],
      });
    } catch (error) {
      console.error('❌ SafeNavigation: Error resetting to Main:', error);
    }
  }
}