// Vision Analysis Types for Google Gemini Vision Integration

/**
 * Fashion item category classification
 */
export type FashionCategory =
  | 'tops'
  | 'bottoms'
  | 'shoes'
  | 'accessories'
  | 'outerwear'
  | 'dress'
  | 'activewear'
  | 'swimwear'
  | 'loungewear'
  | 'undergarments'
  | 'unknown';

/**
 * Fashion style classifications
 */
export type FashionStyle =
  | 'casual'
  | 'formal'
  | 'business'
  | 'streetwear'
  | 'bohemian'
  | 'minimalist'
  | 'vintage'
  | 'glamorous'
  | 'athletic'
  | 'preppy'
  | 'edgy'
  | 'romantic'
  | 'modern';

/**
 * Occasion types for fashion items
 */
export type FashionOccasion =
  | 'casual'
  | 'work'
  | 'business'
  | 'evening'
  | 'formal'
  | 'party'
  | 'wedding'
  | 'date'
  | 'workout'
  | 'beach'
  | 'travel';

/**
 * Color information for fashion items
 */
export interface FashionColor {
  /** Primary/dominant color */
  primary: string;
  /** Secondary color (if applicable) */
  secondary?: string;
  /** Accent colors (if applicable) */
  accents?: string[];
  /** Color family (e.g., warm, cool, neutral) */
  colorFamily?: 'warm' | 'cool' | 'neutral';
}

/**
 * Main vision analysis result from Gemini
 */
export interface VisionAnalysisResult {
  /** Fashion category */
  category: FashionCategory;
  /** More specific sub-category (e.g., 'blouse', 'skinny jeans', 'sneakers') */
  subCategory?: string;
  /** Photo style / shooting orientation */
  photoStyle?: 'flat_lay' | 'on_model' | 'mannequin' | 'hanger' | 'folded' | 'detail_closeup' | 'unknown';
  /** Confidence that photoStyle classification is correct */
  photoStyleConfidence?: number;
  /** True when the image is a phone/computer screenshot of a store app or website */
  isScreenshot?: boolean;
  /** Screenshots only: the product photo inside the page, [ymin, xmin, ymax, xmax] on a 0-1000 scale */
  productPhotoBox?: number[];
  /** Screenshots only: the product title printed on the page */
  visibleProductName?: string;
  /** Dress type (for dresses only) */
  dressType?: 'maxi' | 'midi' | 'mini' | 'shirt-dress' | 'wrap' | 'bodycon' | 'a-line' | 'slip' | 'tank-dress' | 'sundress' | 'formal' | 'casual' | 'not-applicable';
  /** Color analysis */
  colors: FashionColor;
  /** Style classifications */
  styles: FashionStyle[];
  /** Material/fabric (e.g., 'cotton', 'denim', 'leather', 'silk') */
  materials?: string[];
  /** Patterns/prints (e.g., 'solid', 'striped', 'floral', 'polka dot') */
  patterns?: string[];
  /** Suitable occasions */
  occasions?: FashionOccasion[];
  /** AI-generated description */
  description: string;
  /** Confidence score (0-1) */
  confidence: number;
  /** Detected brand (if visible) */
  brandHints?: string[];
  /** Confidence that the first brand hint is exact, visibly supported text (0-1) */
  brandConfidence?: number;
  /** Visible evidence used to identify the brand; "none" means it was not readable */
  brandEvidence?: 'label' | 'logo' | 'printed_text' | 'none';
  /** Fit type (e.g., 'slim', 'regular', 'oversized', 'fitted') */
  fitType?: string;
  /** Gender target (if determinable) */
  genderTarget?: 'male' | 'female' | 'unisex' | 'unknown';
  /** Season suitability */
  seasons?: ('spring' | 'summer' | 'fall' | 'winter')[];
  /** Layering attributes for outfit combination logic */
  layeringAttributes?: {
    /** Can this item be worn over tops/bottoms */
    canLayerOver?: boolean;
    /** Can tops/outerwear be worn over this item */
    canLayerUnder?: boolean;
    /** Layering position in outfit */
    layeringCategory?: 'base' | 'mid' | 'outer' | 'standalone';
    /** Explanation of layering compatibility */
    layeringReasoning?: string;
  };
  /** Gem stylist attributes (formality, warmth, ...); validated before storage. */
  stylist?: {
    formality?: number;
    warmth?: number;
    colorValue?: string;
    patternScale?: string;
    statement?: boolean;
    coverage?: string;
    activity?: string;
    confidence?: number;
  };
}

/**
 * Complementary suggestion from AI analysis
 */
export interface ComplementarySuggestion {
  /** Category of complementary item */
  category: FashionCategory;
  /** Optimized search query */
  searchQuery: string;
  /** Color recommendations */
  recommendedColors: string[];
  /** Style compatibility reasoning */
  reasoning: string;
  /** Styling tips */
  stylingTips: string[];
  /** Priority/importance (1-5) */
  priority: number;
  /** Specific attributes to look for */
  suggestedAttributes?: {
    materials?: string[];
    patterns?: string[];
    styles?: FashionStyle[];
  };
}

/**
 * Request for vision analysis
 */
export interface VisionAnalysisRequest {
  /** Image URI (local file or URL) */
  imageUri: string;
  /** Analysis type */
  analysisType: 'fashion_item' | 'outfit' | 'complementary';
  /** User's style preferences (optional) */
  userPreferences?: {
    styles?: FashionStyle[];
    colors?: string[];
    priceRange?: { min?: number; max?: number };
  };
  /** Additional context (optional) */
  context?: {
    occasion?: FashionOccasion;
    season?: 'spring' | 'summer' | 'fall' | 'winter';
    existingItems?: VisionAnalysisResult[]; // For outfit analysis
  };
}

/**
 * Complete outfit analysis
 */
export interface OutfitAnalysis {
  /** Individual items in the outfit */
  items: VisionAnalysisResult[];
  /** Overall style coherence (0-1) */
  styleCoherence: number;
  /** Color harmony score (0-1) */
  colorHarmony: number;
  /** Overall outfit description */
  overallDescription: string;
  /** Suggested improvements */
  improvements?: string[];
  /** What's missing or could enhance the outfit */
  missingPieces?: ComplementarySuggestion[];
}

/**
 * Error types for vision analysis
 */
export type VisionAnalysisError =
  | 'network_error'
  | 'invalid_image'
  | 'api_error'
  | 'rate_limit'
  | 'no_fashion_detected'
  | 'low_confidence'
  | 'unknown_error';

/**
 * Vision analysis response wrapper
 */
export interface VisionAnalysisResponse {
  success: boolean;
  result?: VisionAnalysisResult;
  error?: {
    type: VisionAnalysisError;
    message: string;
    details?: any;
  };
  processingTime?: number;
}

/**
 * Batch vision analysis for multiple items
 */
export interface BatchVisionAnalysisRequest {
  items: {
    id: string;
    imageUri: string;
  }[];
  analysisType: 'fashion_item' | 'outfit';
}

/**
 * Batch vision analysis response
 */
export interface BatchVisionAnalysisResponse {
  results: {
    id: string;
    analysis?: VisionAnalysisResult;
    error?: {
      type: VisionAnalysisError;
      message: string;
    };
  }[];
  successCount: number;
  failureCount: number;
}
