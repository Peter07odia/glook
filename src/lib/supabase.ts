import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Platform } from 'react-native';
import { Database } from '../types/database.types';
import { NetworkDebugger } from './networkDebug';

// Network state management
let isNetworkConnected = true;
let lastNetworkCheck = 0;
const NETWORK_CHECK_INTERVAL = 5000; // 5 seconds

// Request debouncing
const requestCache = new Map();
const REQUEST_CACHE_DURATION = 1000; // 1 second

// React Native sometimes passes a Headers instance from another realm; convert it safely
const headersToObject = (headers?: HeadersInit | Record<string, string>): Record<string, string> => {
  if (!headers) {
    return {};
  }

  try {
    // new Headers(...) works for objects, arrays, and Headers instances
    const normalized = new Headers(headers as HeadersInit);
    const result: Record<string, string> = {};
    normalized.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  } catch {
    // Fallback for environments without Headers (should be rare)
    if (Array.isArray(headers)) {
      return headers.reduce((acc, [key, value]) => {
        if (key && typeof value !== 'undefined') {
          acc[key] = value;
        }
        return acc;
      }, {} as Record<string, string>);
    }

    return { ...(headers as Record<string, string>) };
  }
};

// Monitor network state
NetInfo.addEventListener(state => {
  isNetworkConnected = state.isConnected ?? false;
  if (!isNetworkConnected) {
    console.log('Network disconnected - Supabase requests will be queued');
  } else {
    console.log('Network connected - Resuming Supabase requests');
  }
});

// Supabase configuration - Use production Supabase
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

// Only log in development (without exposing sensitive data)
if (__DEV__) {
  console.log('✅ Supabase configured');
  console.log('Platform:', Platform.OS, Platform.Version);
}

// iOS Simulator network fix
const isIOSSimulator = __DEV__ && Platform.OS === 'ios';

// Create Supabase client with iOS simulator fixes
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 1, // Further reduced for stability
    },
  },
  global: {
    headers: {
      'User-Agent': 'ColorsOfLife-Mobile/1.0',
      ...(isIOSSimulator && {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      }),
    },
    fetch: async (url, options = {}) => {
      // TEMPORARY FIX: For storage and database requests only, use native fetch to avoid header issues
      // Edge Functions MUST go through normal flow to preserve Authorization headers
      if (url.includes('/storage/v1/') || url.includes('/rest/v1/')) {
        if (__DEV__) {
          console.log('🚀 Using native fetch for storage/database to bypass header issues');
          const headers = (options as any).headers || {};
          console.log('🔍 [DEBUG] Native fetch headers:', {
            hasAuth: !!headers['Authorization'],
            hasApiKey: !!headers['apikey'],
            requestType: url.includes('/storage/v1/') ? 'Storage' : 'Database'
          });
        }
        return fetch(url, options);
      }
      // Enhanced network check for iOS simulator
      const now = Date.now();
      if (now - lastNetworkCheck > NETWORK_CHECK_INTERVAL) {
        try {
          const netState = await NetInfo.fetch();
          isNetworkConnected = netState.isConnected ?? false;
          lastNetworkCheck = now;
          
          if (__DEV__) {
            console.log(`📱 Network check: ${isNetworkConnected ? '✅' : '❌'} Connected (${netState.type})`);
          }
        } catch (e) {
          // If NetInfo fails, assume connected
          isNetworkConnected = true;
          if (__DEV__) {
            console.log('⚠️ NetInfo check failed, assuming connected');
          }
        }
      }

      if (!isNetworkConnected) {
        throw new Error('No network connection available');
      }

      const isEdgeFunctionRequest = url.includes('/functions/v1/');
      const isTryOnEdgeFunctionRequest = url.includes('/functions/v1/gemini-virtual-tryon');
      const isVeoEdgeFunctionRequest = url.includes('/functions/v1/veo-video-generation');

      // Try-on & Veo start can legitimately take longer (image fetch + base64 encoding on server).
      const timeoutDuration = (isTryOnEdgeFunctionRequest)
        ? (isIOSSimulator ? 120000 : 90000)
        : isVeoEdgeFunctionRequest
          ? (isIOSSimulator ? 60000 : 45000)
          : (isIOSSimulator ? 30000 : 15000);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
        if (__DEV__) {
          console.log(`⏰ Request timeout after ${timeoutDuration}ms:`, url.replace(supabaseAnonKey, '***'));
        }
      }, timeoutDuration);

      // Retry logic for iOS Simulator.
      // Never auto-retry try-on or Veo-start requests — they are long-running and not idempotent.
      let retryCount = 0;
      const maxRetries = (isTryOnEdgeFunctionRequest || isVeoEdgeFunctionRequest) ? 0 : (isIOSSimulator ? 3 : 1);
      
      while (retryCount <= maxRetries) {
        try {
          if (__DEV__ && isIOSSimulator) {
            console.log(`🔗 Making request to: ${url.replace(supabaseAnonKey, '***')} (attempt ${retryCount + 1})`);
          }

          // Determine request type for proper header handling
          const isStorageRequest = url.includes('/storage/v1/');
          const isDatabaseRequest = url.includes('/rest/v1/');
          // Build headers with proper precedence - CRITICAL FIX for storage/database operations
          const originalHeaders = headersToObject((options as any).headers);

          // CRITICAL FIX: Always start with original headers (which might be a Headers instance) and only add what's needed
          let finalHeaders: Record<string, string> = {
            ...originalHeaders,
            // Ensure the anon key is always present (without losing Authorization, etc.)
            'apikey': supabaseAnonKey,
          };

          // Add iOS simulator specific headers only if needed
          if (isIOSSimulator) {
            finalHeaders = {
              ...finalHeaders,
              'X-Client-Info': 'supabase-js/ios-simulator',
              // Only add Cache-Control for non-storage requests
              ...((!isStorageRequest) && {
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
              }),
            };
          }

          // Ensure database requests have proper Content-Type only if not already set
          if (isDatabaseRequest && !finalHeaders['Content-Type']) {
            finalHeaders['Content-Type'] = 'application/json';
          }

          // Ensure we have Accept header for non-storage requests
          if (!isStorageRequest && !finalHeaders['Accept']) {
            finalHeaders['Accept'] = 'application/json';
          }

          // Debug logging for development
          if (__DEV__) {
            const requestType = isStorageRequest ? 'STORAGE' : isDatabaseRequest ? 'DATABASE' : isEdgeFunctionRequest ? 'EDGE_FUNCTION' : 'OTHER';
            const contentType = finalHeaders['Content-Type'] || finalHeaders['content-type'];
            const authorization = finalHeaders['Authorization'] || finalHeaders['authorization'];
            const apiKey = finalHeaders['apikey'] || finalHeaders['apiKey'] || finalHeaders['ApiKey'];
            console.log(`📋 Request headers for ${requestType}:`, {
              'Content-Type': contentType,
              'Authorization': authorization ? 'Bearer ***' : 'MISSING',
              'apikey': apiKey ? '***' : 'MISSING',
              url: url.replace(supabaseAnonKey, '***')
            });
          }

          const response = await fetch(url, {
            ...options,
            signal: controller.signal,
            headers: finalHeaders,
          });
          
          clearTimeout(timeoutId);
          NetworkDebugger.logRequest(url, response.ok);
          
          if (__DEV__ && isIOSSimulator) {
            console.log(`📥 Response received: ${response.status} ${response.statusText}`);
          }
          
          return response;
        } catch (error) {
          retryCount++;
          
          if (__DEV__ && isIOSSimulator && retryCount <= maxRetries) {
            console.log(`⚠️ Retry ${retryCount}/${maxRetries} for:`, url.replace(supabaseAnonKey, '***'));
            await new Promise(resolve => setTimeout(resolve, 1000 * retryCount)); // Exponential backoff
            continue;
          }
          
          clearTimeout(timeoutId);
          NetworkDebugger.logRequest(url, false);
          
          // Enhanced error handling for development
          if (error.name === 'AbortError') {
            const timeoutMsg = `Request timeout after ${timeoutDuration}ms - please check your connection`;
            if (__DEV__) {
              console.error('🚨 Timeout Error:', timeoutMsg);
            }
            throw new Error(timeoutMsg);
          }
          
          if (__DEV__) {
            console.error('🚨 Supabase network error:', {
              url: url.replace(supabaseAnonKey, '***'),
              error: error.message,
              name: error.name,
              platform: Platform.OS,
              isSimulator: isIOSSimulator,
              retryCount,
            });
          } else {
            // Production: only log critical info
            console.error('Network error:', error.message);
          }
          
          throw error;
        }
      }
    },
  },
});

// Helper function to check if user is authenticated
export const isAuthenticated = async (): Promise<boolean> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return !!session;
  } catch (error) {
    console.error('Error checking authentication:', error);
    return false;
  }
};

// Helper function to get current user
export const getCurrentUser = async () => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user;
  } catch (error) {
    console.error('Error getting current user:', error);
    return null;
  }
};

// Helper function to get user profile
export const getUserProfile = async (userId: string) => {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    
    if (error) {
      console.error('Error fetching user profile:', error);
      return null;
    }
    
    return data;
  } catch (error) {
    console.error('Network error fetching user profile:', error);
    return null;
  }
};

// Helper function to sign out
export const signOut = async () => {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Error signing out:', error);
      throw error;
    }
  } catch (error) {
    console.error('Network error signing out:', error);
    throw error;
  }
};

export default supabase; 
