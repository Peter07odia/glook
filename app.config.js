// app.config.js - Dynamic Expo configuration with environment variable loading
// This replaces app.json to enable dynamic env var injection during prebuild
// Security: NO secrets hardcoded - all loaded from .env (gitignored) or EAS Secrets

module.exports = ({ config }) => {
  // Required environment variables for core functionality
  const requiredEnvVars = [
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ];

  const defaultScheme = 'colorsoflife';
  const stripeMerchantId =
    process.env.EXPO_PUBLIC_STRIPE_MERCHANT_ID || 'merchant.com.colorsoflife';
  const stripeMerchantCountryCode =
    process.env.EXPO_PUBLIC_STRIPE_MERCHANT_COUNTRY_CODE || 'US';
  const appScheme = process.env.EXPO_PUBLIC_APP_SCHEME || defaultScheme;

  // Only validate when NOT in EAS Build/Submit (EAS uses eas.json env section)
  // Skip validation during eas submit which doesn't need env vars
  if (!process.env.EAS_BUILD && !process.env.CI) {
    const missing = requiredEnvVars.filter(key => !process.env[key]);
    if (missing.length > 0) {
      // Only warn, don't throw - allow submission to proceed
      console.warn(
        `⚠️  Missing environment variables: ${missing.join(', ')}\n` +
        '📝 These are required for local development but not for submission.\n'
      );
    }
  }

  return {
    expo: {
      name: "Glook",
      slug: "colorsoflife-mobile",
      version: "1.0.0",
      orientation: "portrait",
      icon: "./assets/icon.png",
      userInterfaceStyle: "light",
      newArchEnabled: true,
      scheme: appScheme,
      splash: {
        image: "./assets/glook-lettering.png",
        resizeMode: "contain",
        backgroundColor: "#FFFFFF"
      },
      assetBundlePatterns: [
        "**/*"
      ],
      ios: {
        supportsTablet: true,
        bundleIdentifier: "com.colorsoflife.mobile",
        infoPlist: {
          NSCameraUsageDescription: "This app uses the camera for virtual try-on features to help you see how clothes look on you.",
          NSPhotoLibraryUsageDescription: "This app needs access to photo library to save your virtual try-on photos.",
          NSMicrophoneUsageDescription: "This app uses the microphone so you can talk to your AI stylist hands-free.",
          CFBundleURLTypes: [
            {
              CFBundleURLName: "google-signin",
              CFBundleURLSchemes: [
                "com.googleusercontent.apps.343535649128-n1r9b09c7q6q1a3p2h119pdq6blogtja",
                "colorsoflife"
              ]
            },
            {
              CFBundleURLName: "oauth-redirects",
              CFBundleURLSchemes: [
                "colorsoflife"
              ]
            }
          ],
          NSAppTransportSecurity: {
            NSAllowsArbitraryLoads: false,
            NSExceptionDomains: {
              "supabase.co": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "jiwiclemrwjojoewmcnc.supabase.co": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: false,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "n8n.cloud": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "jabaranks7.app.n8n.cloud": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: false,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "fal.ai": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "openai.com": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "api.openai.com": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: false,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "googleapis.com": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              },
              "brave.com": {
                NSExceptionMinimumTLSVersion: "TLSv1.2",
                NSExceptionRequiresForwardSecrecy: true,
                NSIncludesSubdomains: true,
                NSExceptionAllowsInsecureHTTPLoads: false
              }
            }
          },
          LSApplicationQueriesSchemes: ["http", "https"]
        }
      },
      android: {
        package: "com.colorsoflife.mobile",
        adaptiveIcon: {
          foregroundImage: "./assets/adaptive-icon.png",
          backgroundColor: "#7928CA"
        },
        permissions: [
          "android.permission.CAMERA",
          "android.permission.WRITE_EXTERNAL_STORAGE",
          "android.permission.INTERNET",
          "android.permission.ACCESS_NETWORK_STATE",
          "android.permission.READ_EXTERNAL_STORAGE",
          "android.permission.ACCESS_MEDIA_LOCATION",
          "android.permission.RECORD_AUDIO"
        ]
      },
      plugins: [
        [
          '@stripe/stripe-react-native',
          {
            merchantIdentifier: stripeMerchantId,
            merchantCountryCode: stripeMerchantCountryCode,
            enableGooglePay: true,
          },
        ],
        [
          "expo-camera",
          {
            cameraPermission: "Allow $(PRODUCT_NAME) to access your camera for virtual try-on features."
          }
        ],
        [
          "expo-media-library",
          {
            photosPermission: "Allow $(PRODUCT_NAME) to access your photos to save virtual try-on images.",
            savePhotosPermission: "Allow $(PRODUCT_NAME) to save photos.",
            isAccessMediaLocationEnabled: true
          }
        ],
        "expo-apple-authentication",
        "expo-font",
        "expo-web-browser",
        "react-native-iap"
      ],
      extra: {
        eas: {
          projectId: "067bd937-512d-459c-a383-014e3a970286"
        },
        // DYNAMIC ENVIRONMENT VARIABLE INJECTION
        // These are loaded from .env during local/dev builds
        // and from EAS Secrets during cloud builds (via eas.json env section)

        // Supabase Configuration
        supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
        supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
        // NOTE: Service role key must NEVER be in client bundle.
        // It is only used server-side in Supabase Edge Function secrets.

        // AI Services
        openaiApiKey: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
        falApiKey: process.env.EXPO_PUBLIC_FAL_API_KEY,

        // Search Providers
        braveApiKey: process.env.EXPO_PUBLIC_BRAVE_API_KEY,
        googleShoppingApiKey: process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY,
        googleSearchEngineId: process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID,
        googleShoppingEnabled: process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED,

        // Google OAuth Configuration
        googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,

        // App Configuration
        appScheme,

        // Stripe configuration for PaymentSheet / Apple Pay
        stripePublishableKey: process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY,
        stripeMerchantIdentifier: stripeMerchantId,
        stripeMerchantCountryCode,
        stripeUrlScheme: appScheme,

        // n8n Workflow Integration
        n8nWebhookUrl: process.env.EXPO_PUBLIC_N8N_WEBHOOK_URL,
        n8nVideoWebhookUrl: process.env.EXPO_PUBLIC_N8N_VIDEO_WEBHOOK_URL,

        // Local AI Processing Feature Flags
        enableLocalAvatarCreation: process.env.EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION === 'true',
        enableLocalVirtualTryon: process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON === 'true',
        enableLocalVideoGeneration: process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIDEO_GENERATION === 'true',
        enableLocalEmmaChat: process.env.EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT === 'true',
      }
    }
  };
};
