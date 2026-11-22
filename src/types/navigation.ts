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

/** One piece of a whole outfit sent to the Try On canvas. */
export type TryOnOutfitPieceLink = {
  id: string;
  /** Wardrobe record id; the canvas prefers its own loaded record (flat lay). */
  wardrobeItemId?: string;
  name: string;
  category?: string;
  image: string;
  /** Retailer listing the piece was matched to (Finder "Try on this look"). */
  shop?: { url: string; brand?: string; price?: string };
};

/** A whole outfit for the canvas; `nonce` makes repeated sends re-fire. */
export type TryOnOutfitLink = {
  pieces: TryOnOutfitPieceLink[];
  nonce: number;
  /** Pose from the source photo (Finder "Try on this look"); replaces the default try-on pose. */
  poseDirective?: string;
};

export type RootTabParamList = {
  Discover: undefined;
  TryOn: {
    product?: TryOnProductDeepLink;
    outfit?: TryOnOutfitLink;
    garment?: TryOnGarmentDeepLink;
    preparation?: GarmentPreparationRequest;
    // Load a saved result back onto the canvas to keep editing it (composite).
    // editNonce is a one-shot trigger so repeated "Edit in canvas" taps re-fire.
    editResult?: TryOnResult;
    editNonce?: number;
    // The specific variation image the user was viewing when they tapped Edit,
    // so the canvas opens on that exact pose/scene/color/video — not the base.
    editVariationImageUrl?: string;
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
    // colorsoflife://planner?plannerDate=YYYY-MM-DD&from=widget opens the
    // planner on that day (the Daily Fit widget links here when it needs a fix).
    plannerDate?: string;
    fashionArticleSlug?: string;
    fashionArticleNonce?: number;
    // Editor "stories ready" push: open Fashion News on the Drafts tab.
    fashionDrafts?: boolean;
    from?: string;
  } | undefined; // AI Chat Stylist with optional try-on context or product context
  Wardrobe: {
    highlightItemId?: string;
    refreshToken?: number;
  } | undefined;
  Profile: {
    tryOnResultId?: string;
    date?: string;
    // One-shot nonce: when present (and changed), open the in-app subscription
    // paywall inside ProfileScreen's SettingsModal. Used by other tabs to route
    // an "Upgrade" tap to the real in-app paywall instead of an external page.
    openSubscription?: number;
    // Price-drop notification tap: the watch to open, plus a one-shot nonce.
    priceWatchId?: string;
    priceWatchNonce?: number;
  } | undefined;
};

export type RootStackParamList = {
  Main: NavigatorScreenParams<RootTabParamList> | undefined;
  Onboarding: undefined;
  ProductDetail: { productId: string };
  TryOnResult: { imageUri: string; productId: string };
  SearchScreen: { mode?: 'search' | 'trending'; initialQuery?: string; photoSearchRequestId?: number } | undefined;
};
