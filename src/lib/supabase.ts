import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Platform } from 'react-native';
import { Database } from '../types/database.types';
import { NetworkDebugger } from './networkDebug';
import { debugLog, verboseLogsEnabled } from './debugLogging';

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

const getHeaderValue = (headers: Record<string, string>, headerName: string): string | undefined => {
  const normalizedName = headerName.toLowerCase();
  const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === normalizedName);
  return existingKey ? headers[existingKey] : undefined;
};

// Monitor network state
NetInfo.addEventListener(state => {
  isNetworkConnected = state.isConnected ?? false;
  if (!isNetworkConnected) {
    debugLog('Network disconnected');
  } else {
    debugLog('Network connected');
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
  debugLog('✅ Supabase configured', { platform: Platform.OS, version: Platform.Version });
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
    fetch: async (url, options: RequestInit = {}) => {
      // NOTE: storage (/storage/v1/) and database (/rest/v1/) requests must continue
      // through the flow below so the apikey header (and any Authorization JWT) get
      // injected. A previous "temporary" early-return here used plain fetch and
      // dropped those headers, causing 42501 "permission denied" from RLS.
      // Enhanced network check for iOS simulator
      const now = Date.now();
      if (now - lastNetworkCheck > NETWORK_CHECK_INTERVAL) {
        try {
          const netState = await NetInfo.fetch();
          isNetworkConnected = netState.isConnected ?? false;
          lastNetworkCheck = now;
          
          if (__DEV__) {
            debugLog(`📱 Network check: ${isNetworkConnected ? '✅' : '❌'} Connected (${netState.type})`);
          }
        } catch (e) {
          // If NetInfo fails, assume connected
          isNetworkConnected = true;
          if (__DEV__) {
            debugLog('⚠️ NetInfo check failed, assuming connected');
          }
        }
      }

      if (!isNetworkConnected) {
        throw new Error('No network connection available');
      }

      const isEdgeFunctionRequest = url.includes('/functions/v1/');
      const isTryOnEdgeFunctionRequest = url.includes('/functions/v1/gemini-virtual-tryon');
      const isVeoEdgeFunctionRequest = url.includes('/functions/v1/veo-video-generation');
      const isDetectionRequest = url.includes('/functions/v1/garment-detection');

      // Try-on & Veo start can legitimately take longer (image fetch + base64 encoding on server).
      const timeoutDuration = (isTryOnEdgeFunctionRequest)
        ? (isIOSSimulator ? 120000 : 90000)
        : isVeoEdgeFunctionRequest
          ? (isIOSSimulator ? 60000 : 45000)
          : isDetectionRequest ? 45000 : (isIOSSimulator ? 30000 : 15000);
      const callerSignal = options.signal;

      // Retry logic for iOS Simulator.
      // AI work may continue on the server after a client disconnects. Do not
      // auto-retry it and start duplicate generation/detection work.
      let retryCount = 0;
      const maxRetries = (isTryOnEdgeFunctionRequest || isVeoEdgeFunctionRequest || isDetectionRequest)
        ? 0 : (isIOSSimulator ? 3 : 0);
      
      while (retryCount <= maxRetries) {
        // An AbortSignal stays aborted forever: every attempt needs a fresh one.
        const controller = new AbortController();
        const abortFromCaller = () => controller.abort();
        if (callerSignal?.aborted) controller.abort();
        else callerSignal?.addEventListener('abort', abortFromCaller, { once: true });
        const timeoutId = setTimeout(() => {
          controller.abort();
        }, timeoutDuration);
        const cleanUpAttempt = () => {
          clearTimeout(timeoutId);
          callerSignal?.removeEventListener('abort', abortFromCaller);
        };
        try {
          if (__DEV__ && isIOSSimulator) {
            debugLog(`🔗 Making request to: ${url.replace(supabaseAnonKey, '***')} (attempt ${retryCount + 1})`);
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
          if (isDatabaseRequest && !getHeaderValue(finalHeaders, 'Content-Type')) {
            finalHeaders['Content-Type'] = 'application/json';
          }

          // Ensure we have Accept header for non-storage requests
          if (!isStorageRequest && !getHeaderValue(finalHeaders, 'Accept')) {
            finalHeaders['Accept'] = 'application/json';
          }

          // Debug logging for development
          if (__DEV__ && verboseLogsEnabled) {
            const requestType = isStorageRequest ? 'STORAGE' : isDatabaseRequest ? 'DATABASE' : isEdgeFunctionRequest ? 'EDGE_FUNCTION' : 'OTHER';
            const contentType = getHeaderValue(finalHeaders, 'Content-Type');
            const accept = getHeaderValue(finalHeaders, 'Accept');
            const authorization = getHeaderValue(finalHeaders, 'Authorization');
            const apiKey = getHeaderValue(finalHeaders, 'apikey');
            debugLog(`📋 Request headers for ${requestType}:`, {
              'Content-Type': contentType,
              'Accept': accept,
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
          
          cleanUpAttempt();
          NetworkDebugger.logRequest(url, response.ok);
          
          if (__DEV__ && isIOSSimulator) {
            debugLog(`📥 Response received: ${response.status} ${response.statusText}`);
          }
          
          return response;
        } catch (error) {
          cleanUpAttempt();
          retryCount++;
          // A caller cancelling/navigation away must never trigger a retry.
          if (callerSignal?.aborted) throw error;
          
          if (retryCount <= maxRetries) {
            debugLog(`⚠️ Retry ${retryCount}/${maxRetries} for:`, url.replace(supabaseAnonKey, '***'));
            await new Promise(resolve => setTimeout(resolve, 1000 * retryCount)); // Exponential backoff
            continue;
          }
          
          NetworkDebugger.logRequest(url, false);
          
          // Enhanced error handling for development
          if (error.name === 'AbortError') {
            const timeoutMsg = `Request timed out after ${timeoutDuration}ms`;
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
