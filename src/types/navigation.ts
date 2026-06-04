import { TryOnResult } from '../services/virtualTryOnService';
import { NavigatorScreenParams } from '@react-navigation/native';
import type { GarmentPreparationRequest } from '../services/garmentPreparationModel';

export type TryOnProductDeepLink = {
  id: string;
  title: string;
  image?: string;
  brand?: string;
  price?: string;
  url?: string;
};

export type TryOnGarmentDeepLink = {
  label: string;
  description: string;
  sourceImage: string;
  sourceLookImage?: string;
  bbox: { x: number; y: number; w: number; h: number };
  kind?: 'piece' | 'set';
  members?: string[];
  detectionVersion?: number;
};

export type RootTabParamList = {
  Discover: undefined;
  TryOn: {
    product?: TryOnProductDeepLink;
    garment?: TryOnGarmentDeepLink;
    preparation?: GarmentPreparationRequest;
  } | undefined;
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
