// Environment Validation Utility
// Validates active app configuration at startup.

export interface EnvironmentConfig {
  supabase: {
    url: string;
    anonKey: string;
  };
  gemini: {
    apiKey: string;
  };
  google: {
    apiKey: string;
    searchEngineId: string;
    enabled: boolean;
    webClientId: string;
    iosClientId: string;
    androidClientId: string;
  };
  brave: {
    apiKey: string;
  };
  stripe: {
    publishableKey: string;
  };
  weather: {
    apiKey: string;
  };
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  config: Partial<EnvironmentConfig>;
}

const isPlaceholder = (value: string) =>
  value.includes('XXXXX') || value.includes('your_') || value.includes('_here');

export function validateEnvironment(): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

  if (!supabaseUrl) {
    errors.push('Missing EXPO_PUBLIC_SUPABASE_URL');
  } else if (!supabaseUrl.startsWith('https://')) {
    errors.push('EXPO_PUBLIC_SUPABASE_URL must be HTTPS');
  }

  if (!supabaseAnonKey) {
    errors.push('Missing EXPO_PUBLIC_SUPABASE_ANON_KEY');
  } else if (!supabaseAnonKey.startsWith('eyJ')) {
    errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY appears to be invalid');
  }

  const geminiKey =
    process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GENAI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY ||
    '';

  if (!geminiKey) {
    errors.push('Missing Gemini API key (set EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY)');
  } else if (isPlaceholder(geminiKey) || geminiKey.length < 30) {
    errors.push('Gemini API key appears to be a placeholder');
  } else if (!geminiKey.startsWith('AI') && !geminiKey.startsWith('AIza')) {
    warnings.push('Gemini API key format is unusual; expected to start with AI... or AIza...');
  }

  const googleApiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || '';
  const googleEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
  const googleEnabled = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED === 'true';

  if (!googleApiKey) {
    warnings.push('Missing legacy EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY - active search is handled by the fashion-search Edge Function');
  } else if (!googleApiKey.startsWith('AIza')) {
    warnings.push('EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY format is unusual');
  } else if (isPlaceholder(googleApiKey)) {
    warnings.push('EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY appears to be a placeholder');
  }

  if (!googleEngineId) {
    warnings.push('Missing legacy EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID - active search is handled by the fashion-search Edge Function');
  }

  if (!googleEnabled) {
    warnings.push('Google Shopping search is disabled');
  }

  const googleWebClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
    '';
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';
  const googleAndroidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '';

  if (!googleWebClientId) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID - Google Sign-In will not work');
  } else if (!googleWebClientId.includes('.apps.googleusercontent.com') || isPlaceholder(googleWebClientId)) {
    errors.push('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID appears to be invalid');
  }

  if (!googleIosClientId) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID - iOS Google Sign-In will not work');
  } else if (!googleIosClientId.includes('.apps.googleusercontent.com') || isPlaceholder(googleIosClientId)) {
    errors.push('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID appears to be invalid');
  }

  if (!googleAndroidClientId) {
    warnings.push('Missing EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID - Android Google Sign-In will not work');
  } else if (!googleAndroidClientId.includes('.apps.googleusercontent.com') || isPlaceholder(googleAndroidClientId)) {
    warnings.push('EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID appears to be invalid');
  }

  const braveApiKey = process.env.EXPO_PUBLIC_BRAVE_API_KEY || '';
  if (!braveApiKey) {
    warnings.push('Missing EXPO_PUBLIC_BRAVE_API_KEY - Brave search fallback unavailable');
  }

  const stripePublishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '';
  if (!stripePublishableKey) {
    warnings.push('Missing EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY - Stripe PaymentSheet unavailable');
  }

  const weatherApiKey = process.env.EXPO_PUBLIC_WEATHER_API_KEY || '';
  if (!weatherApiKey) {
    warnings.push('Missing EXPO_PUBLIC_WEATHER_API_KEY - weather-aware planning unavailable');
  }

  const config: Partial<EnvironmentConfig> = {
    supabase: {
      url: supabaseUrl,
      anonKey: supabaseAnonKey,
    },
    gemini: {
      apiKey: geminiKey,
    },
    google: {
      apiKey: googleApiKey,
      searchEngineId: googleEngineId,
      enabled: googleEnabled,
      webClientId: googleWebClientId,
      iosClientId: googleIosClientId,
      androidClientId: googleAndroidClientId,
    },
    brave: {
      apiKey: braveApiKey,
    },
    stripe: {
      publishableKey: stripePublishableKey,
    },
    weather: {
      apiKey: weatherApiKey,
    },
  };

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    config,
  };
}

export function logValidationResults(result: ValidationResult): void {
  console.log('\n🔍 Environment Validation Results:');

  if (result.isValid) {
    console.log('✅ All required environment variables are present');
  } else {
    console.log('❌ Environment validation failed');
    result.errors.forEach(error => console.error(`  ❌ ${error}`));
  }

  if (result.warnings.length > 0) {
    console.log('\n⚠️ Warnings:');
    result.warnings.forEach(warning => console.warn(`  ⚠️ ${warning}`));
  }

  console.log('\n📊 Configuration Summary:');
  console.log(`  Supabase: ${result.config.supabase?.url ? '✅' : '❌'}`);
  console.log(`  Gemini: ${result.config.gemini?.apiKey ? '✅' : '❌'}`);
  console.log(`  Google Search: ${result.config.google?.apiKey ? '✅' : '❌'}`);
  console.log(`  Google OAuth: ${result.config.google?.webClientId ? '✅' : '❌'}`);
  console.log(`  Brave Search: ${result.config.brave?.apiKey ? '✅' : '⚠️'}`);
  console.log(`  Stripe: ${result.config.stripe?.publishableKey ? '✅' : '⚠️'}`);
  console.log(`  Weather: ${result.config.weather?.apiKey ? '✅' : '⚠️'}`);
  console.log('');
}

export function initializeEnvironmentValidation(): ValidationResult {
  const result = validateEnvironment();
  logValidationResults(result);

  if (!result.isValid) {
    console.error('⚠️ App may not function correctly due to missing environment variables');
    console.error('⚠️ Please check your .env file and ensure all required keys are set');
  }

  return result;
}

export function validateService(service: keyof EnvironmentConfig): boolean {
  const result = validateEnvironment();
  const serviceConfig = result.config[service];

  switch (service) {
    case 'gemini':
      return !!(serviceConfig as EnvironmentConfig['gemini'])?.apiKey;
    case 'google':
      return !!(serviceConfig as EnvironmentConfig['google'])?.apiKey?.startsWith('AIza') &&
        !!(serviceConfig as EnvironmentConfig['google'])?.searchEngineId;
    case 'supabase':
      return !!(serviceConfig as EnvironmentConfig['supabase'])?.url?.startsWith('https://') &&
        !!(serviceConfig as EnvironmentConfig['supabase'])?.anonKey?.startsWith('eyJ');
    case 'brave':
      return !!(serviceConfig as EnvironmentConfig['brave'])?.apiKey;
    case 'stripe':
      return !!(serviceConfig as EnvironmentConfig['stripe'])?.publishableKey;
    case 'weather':
      return !!(serviceConfig as EnvironmentConfig['weather'])?.apiKey;
    default:
      return !!serviceConfig;
  }
}
