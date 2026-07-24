// Environment Validation Utility
// Validates active app configuration at startup.

export interface EnvironmentConfig {
  supabase: {
    url: string;
    anonKey: string;
  };
  google: {
    webClientId: string;
    iosClientId: string;
    androidClientId: string;
  };
  search: {
    serverManaged: boolean;
  };
  weather: {
    serverManaged: boolean;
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

  const config: Partial<EnvironmentConfig> = {
    supabase: {
      url: supabaseUrl,
      anonKey: supabaseAnonKey,
    },
    google: {
      webClientId: googleWebClientId,
      iosClientId: googleIosClientId,
      androidClientId: googleAndroidClientId,
    },
    search: {
      serverManaged: true,
    },
    weather: {
      serverManaged: true,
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
  console.log(`  Search: ${result.config.search?.serverManaged ? '✅ Server-managed' : '❌'}`);
  console.log(`  Google OAuth: ${result.config.google?.webClientId ? '✅' : '❌'}`);
  console.log(`  Weather: ${result.config.weather?.serverManaged ? '✅ Server-managed' : '⚠️'}`);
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
    case 'google':
      return !!(serviceConfig as EnvironmentConfig['google'])?.webClientId;
    case 'search':
      return !!(serviceConfig as EnvironmentConfig['search'])?.serverManaged;
    case 'supabase':
      return !!(serviceConfig as EnvironmentConfig['supabase'])?.url?.startsWith('https://') &&
        !!(serviceConfig as EnvironmentConfig['supabase'])?.anonKey?.startsWith('eyJ');
    case 'weather':
      return !!(serviceConfig as EnvironmentConfig['weather'])?.serverManaged;
    default:
      return !!serviceConfig;
  }
}
