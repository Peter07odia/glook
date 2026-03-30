import { TryOnResult } from '../services/virtualTryOnService';
import { NavigatorScreenParams } from '@react-navigation/native';

export type RootTabParamList = {
  TryOn: undefined;
  Search: {
    tryOnContext?: TryOnResult;
    productContext?: {
      id: string;
      name: string;
      image: string;
      price?: number;
      currency?: string;
      brand?: string;
      url?: string;
      source?: string;
    };
  } | undefined; // AI Chat Stylist with optional try-on context or product context
  Wardrobe: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Main: NavigatorScreenParams<RootTabParamList> | undefined;
  Onboarding: undefined;
  ProductDetail: { productId: string };
  TryOnResult: { imageUri: string; productId: string };
  SearchScreen: { mode?: 'search' | 'trending'; initialQuery?: string } | undefined;
}; 
