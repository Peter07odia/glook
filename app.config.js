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
      version: "8.0.3",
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
        // Existing App Store versions support iPad. Keep that device support,
        // but opt out of iPad multitasking because Glook is portrait-only.
        requireFullScreen: true,
        bundleIdentifier: "com.colorsoflife.mobile",
        infoPlist: {
          ITSAppUsesNonExemptEncryption: false,
          NSCameraUsageDescription: "Glook uses the camera to take photos of clothing for your wardrobe and virtual try-on.",
          NSPhotoLibraryUsageDescription: "Glook needs photo access to select clothing photos for your wardrobe and save try-on images.",
          NSLocationWhenInUseUsageDescription: "Glook uses your location while the app is open to provide weather-aware outfit suggestions.",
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
        package: "com.glook.mobile",
        allowBackup: false,
        adaptiveIcon: {
          foregroundImage: "./assets/adaptive-icon.png",
          backgroundColor: "#7928CA"
        },
        permissions: [
          "android.permission.CAMERA",
          "android.permission.INTERNET",
          "android.permission.ACCESS_NETWORK_STATE",
          "android.permission.ACCESS_COARSE_LOCATION",
          "android.permission.ACCESS_FINE_LOCATION",
          "android.permission.READ_MEDIA_IMAGES",
          "android.permission.READ_MEDIA_VIDEO",
          "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
          "android.permission.VIBRATE",
          "com.android.vending.BILLING"
        ],
        blockedPermissions: [
          "android.permission.ACCESS_MEDIA_LOCATION",
          "android.permission.MODIFY_AUDIO_SETTINGS",
          "android.permission.READ_EXTERNAL_STORAGE",
          "android.permission.READ_MEDIA_AUDIO",
          "android.permission.RECORD_AUDIO",
          "android.permission.SYSTEM_ALERT_WINDOW",
          "android.permission.WRITE_EXTERNAL_STORAGE"
        ]
      },
      plugins: [
        [
          "expo-camera",
          {
            cameraPermission: "Allow $(PRODUCT_NAME) to take photos of clothing for your wardrobe and virtual try-on."
          }
        ],
        [
          "expo-media-library",
          {
            photosPermission: "Allow $(PRODUCT_NAME) to select clothing photos for your wardrobe and save virtual try-on images.",
            savePhotosPermission: "Allow $(PRODUCT_NAME) to save photos.",
            isAccessMediaLocationEnabled: false
          }
        ],
        [
          "expo-location",
          {
            locationWhenInUsePermission: "Allow Glook to use your location while the app is open for weather-aware outfit suggestions."
          }
        ],
        "expo-asset",
        "expo-apple-authentication",
        "expo-notifications",
        "expo-font",
        "expo-web-browser",
        "react-native-iap",
        "./plugins/withAndroidDailyFitWidget"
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

        // Google OAuth Configuration
        googleWebClientId:
          process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
          process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
        googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,

        // App Configuration
        appScheme,

        // AI feature config
        videoGenerationProvider: process.env.EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER || 'veo',
      }
    }
  };
};
