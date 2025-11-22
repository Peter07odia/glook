// Environment Validation Utility
// Validates API keys and configuration at app startup to catch issues early

export interface EnvironmentConfig {
  supabase: {
    url: string;
    anonKey: string;
  };
  openai: {
    apiKey: string;
  };
  gemini: {
    apiKey: string;
  };
  n8n: {
    webhookUrl: string;
  };
  google: {
    apiKey: string;
    searchEngineId: string;
    enabled: boolean;
    // OAuth configuration (simplified)
    webClientId: string;
    iosClientId: string;
    androidClientId: string;
  };
  brave: {
    apiKey: string;
  };
  firecrawl: {
    apiKey: string;
    enabled: boolean;
  };
  fal: {
    apiKey: string;
  };
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  config: Partial<EnvironmentConfig>;
}

/**
 * Validates that all required environment variables are present and properly formatted
 */
export function validateEnvironment(): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Supabase validation
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl) {
    errors.push('Missing EXPO_PUBLIC_SUPABASE_URL');
  } else if (!supabaseUrl.startsWith('https://')) {
    errors.push('EXPO_PUBLIC_SUPABASE_URL must be HTTPS');
  }

  if (!supabaseAnonKey) {
    errors.push('Missing EXPO_PUBLIC_SUPABASE_ANON_KEY');
  } else if (!supabaseAnonKey.startsWith('eyJ')) {
    errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY appears to be invalid (should start with eyJ)');
  }

  // Gemini validation (primary chat engine)
  const geminiKey =
    process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GENAI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY;
  if (!geminiKey) {
    errors.push('Missing Gemini API key (set EXPO_PUBLIC_GEMINI_API_KEY or EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY) - AI stylist chat will not work');
  } else if (geminiKey.includes('XXXXX') || geminiKey.length < 30) {
    errors.push('EXPO_PUBLIC_GEMINI_API_KEY appears to be a placeholder');
  } else if (!geminiKey.startsWith('AI') && !geminiKey.startsWith('AIza')) {
    warnings.push('Gemini API key format is unusual; expected to start with AI... or AIza...');
  }

  // OpenAI validation (legacy features)
  const openaiKey = process.env.EXPO_PUBLIC_OPENAI_API_KEY;
  if (!openaiKey) {
    warnings.push('EXPO_PUBLIC_OPENAI_API_KEY not configured - legacy OpenAI features will be disabled');
  } else if (!openaiKey.startsWith('sk-')) {
    warnings.push('EXPO_PUBLIC_OPENAI_API_KEY appears to be invalid (should start with sk-)');
  } else if (openaiKey.includes('XXXXX') || openaiKey.length < 40) {
    warnings.push('EXPO_PUBLIC_OPENAI_API_KEY appears to be a placeholder');
  }

  // N8N validation (optional if local processing is enabled)
  const n8nUrl = process.env.EXPO_PUBLIC_N8N_WEBHOOK_URL;
  const localEmmaEnabled = process.env.EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT === 'true';
  const localTryOnEnabled = process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON === 'true';

  if (!n8nUrl && !localEmmaEnabled) {
    warnings.push('Missing EXPO_PUBLIC_N8N_WEBHOOK_URL - AI stylist will use local processing only');
  } else if (n8nUrl && !n8nUrl.startsWith('https://')) {
    warnings.push('EXPO_PUBLIC_N8N_WEBHOOK_URL should be HTTPS if used');
  } else if (n8nUrl && !n8nUrl.includes('/webhook/personal-stylist')) {
    warnings.push('EXPO_PUBLIC_N8N_WEBHOOK_URL should include /personal-stylist endpoint if used');
  }

  if (localEmmaEnabled && localTryOnEnabled) {
    console.log('✅ Local AI processing enabled - n8n webhook optional');
  }

  // Google Search validation
  const googleApiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY;
  const googleEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID;
  const googleEnabled = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED === 'true';

  if (!googleApiKey) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY - Search will not work');
  } else if (!googleApiKey.startsWith('AIza')) {
    errors.push('EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY appears to be invalid (should start with AIza)');
  } else if (googleApiKey.includes('XXXXX') || googleApiKey.length < 30) {
    errors.push('EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY appears to be a placeholder');
  }

  if (!googleEngineId) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID - Search will not work');
  }

  if (!googleEnabled) {
    warnings.push('Google Shopping search is disabled');
  }

  // Google OAuth validation (for Google Sign-In)
  const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const googleAndroidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;

  if (!googleWebClientId) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID - Google Sign-In will not work');
  } else if (!googleWebClientId.includes('.apps.googleusercontent.com')) {
    errors.push('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID appears to be invalid (should end with .apps.googleusercontent.com)');
  } else if (googleWebClientId.includes('your_') || googleWebClientId.includes('_here')) {
    errors.push('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID appears to be a placeholder');
  }

  if (!googleIosClientId) {
    errors.push('Missing EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID - iOS Google Sign-In will not work');
  } else if (!googleIosClientId.includes('.apps.googleusercontent.com')) {
    errors.push('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID appears to be invalid (should end with .apps.googleusercontent.com)');
  }

  if (!googleAndroidClientId) {
    warnings.push('Missing EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID - Android Google Sign-In will not work');
  } else if (!googleAndroidClientId.includes('.apps.googleusercontent.com')) {
    warnings.push('EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID appears to be invalid (should end with .apps.googleusercontent.com)');
  }

  // Note: GOOGLE_CLIENT_SECRET no longer needed for simplified OAuth
  // Supabase handles server-side OAuth operations automatically

  // Brave Search validation
  const braveApiKey = process.env.EXPO_PUBLIC_BRAVE_API_KEY;
  if (!braveApiKey) {
    warnings.push('Missing EXPO_PUBLIC_BRAVE_API_KEY - Brave search fallback unavailable');
  }

  // Firecrawl validation
  const firecrawlKey = process.env.EXPO_PUBLIC_FIRECRAWL_API_KEY;
  const firecrawlEnabled = process.env.EXPO_PUBLIC_ENABLE_FIRECRAWL_ENHANCEMENT === 'true';

  if (!firecrawlKey && firecrawlEnabled) {
    warnings.push('Firecrawl enhancement enabled but EXPO_PUBLIC_FIRECRAWL_API_KEY missing');
  } else if (firecrawlKey && !firecrawlKey.startsWith('fc-')) {
    warnings.push('EXPO_PUBLIC_FIRECRAWL_API_KEY should start with fc-');
  }

  // FAL validation
  const falApiKey = process.env.EXPO_PUBLIC_FAL_API_KEY;
  if (!falApiKey) {
    warnings.push('Missing EXPO_PUBLIC_FAL_API_KEY - Avatar creation may not work');
  } else if (!falApiKey.includes('Key ') && !falApiKey.includes(':')) {
    warnings.push('EXPO_PUBLIC_FAL_API_KEY format may be incorrect (expected: Key xxx:xxx or xxx-xxx-xxx)');
  }

  const config: Partial<EnvironmentConfig> = {
    supabase: {
      url: supabaseUrl || '',
      anonKey: supabaseAnonKey || '',
    },
    openai: {
      apiKey: openaiKey || '',
    },
    gemini: {
      apiKey:
        process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
        process.env.EXPO_PUBLIC_GOOGLE_GENAI_API_KEY ||
        process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY ||
        '',
    },
    n8n: {
      webhookUrl: n8nUrl || '',
    },
    google: {
      apiKey: googleApiKey || '',
      searchEngineId: googleEngineId || '',
      enabled: googleEnabled,
      // OAuth configuration (simplified)
      webClientId: googleWebClientId || '',
      iosClientId: googleIosClientId || '',
      androidClientId: googleAndroidClientId || '',
    },
    brave: {
      apiKey: braveApiKey || '',
    },
    firecrawl: {
      apiKey: firecrawlKey || '',
      enabled: firecrawlEnabled,
    },
    fal: {
      apiKey: falApiKey || '',
    },
  };

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    config,
  };
}

/**
 * Logs validation results to console with appropriate styling
 */
export function logValidationResults(result: ValidationResult): void {
  console.log('\n🔍 Environment Validation Results:');

  if (result.isValid) {
    console.log('✅ All required environment variables are present');
  } else {
    console.log('❌ Environment validation failed');
    result.errors.forEach(error => {
      console.error(`  ❌ ${error}`);
    });
  }

  if (result.warnings.length > 0) {
    console.log('\n⚠️ Warnings:');
    result.warnings.forEach(warning => {
      console.warn(`  ⚠️ ${warning}`);
    });
  }

  console.log('\n📊 Configuration Summary:');
  console.log(`  Supabase: ${result.config.supabase?.url ? '✅' : '❌'}`);
  console.log(`  Gemini: ${result.config.gemini?.apiKey ? '✅' : '❌'}`);
  console.log(`  OpenAI: ${result.config.openai?.apiKey ? '✅' : '⚠️'}`);
  const localEmmaEnabled = process.env.EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT === 'true';
  const localTryOnEnabled = process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON === 'true';
  const n8nStatus = result.config.n8n?.webhookUrl ? '✅' : (localEmmaEnabled && localTryOnEnabled ? '⚠️ (local)' : '❌');
  console.log(`  N8N: ${n8nStatus}`);
  console.log(`  Google Search: ${result.config.google?.apiKey ? '✅' : '❌'}`);
  console.log(`  Google OAuth: ${result.config.google?.webClientId ? '✅' : '❌'}`);
  console.log(`  Brave Search: ${result.config.brave?.apiKey ? '✅' : '⚠️'}`);
  console.log(`  Firecrawl: ${result.config.firecrawl?.apiKey ? '✅' : '⚠️'} (${result.config.firecrawl?.enabled ? 'enabled' : 'disabled'})`);
  console.log(`  FAL: ${result.config.fal?.apiKey ? '✅' : '⚠️'}`);
  console.log('');
}

/**
 * Validates environment on app startup and returns validation result
 * This should be called early in the app initialization process
 */
export function initializeEnvironmentValidation(): ValidationResult {
  const result = validateEnvironment();
  logValidationResults(result);

  if (!result.isValid) {
    console.error('⚠️ App may not function correctly due to missing environment variables');
    console.error('⚠️ Please check your .env file and ensure all required keys are set');
  }

  return result;
}

/**
 * Quick validation function for specific services
 */
export function validateService(service: keyof EnvironmentConfig): boolean {
  const result = validateEnvironment();
  const serviceConfig = result.config[service];

  switch (service) {
    case 'gemini':
      return !!(serviceConfig as any)?.apiKey;
    case 'openai':
      return !!(serviceConfig as any)?.apiKey?.startsWith('sk-');
    case 'google':
      return !!(serviceConfig as any)?.apiKey?.startsWith('AIza') && !!(serviceConfig as any)?.searchEngineId;
    case 'n8n':
      return !!(serviceConfig as any)?.webhookUrl?.startsWith('https://');
    case 'supabase':
      return !!(serviceConfig as any)?.url?.startsWith('https://') && !!(serviceConfig as any)?.anonKey?.startsWith('eyJ');
    default:
      return !!serviceConfig;
  }
}
