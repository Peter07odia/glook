// React Native compatible encoding utilities
// Replaces Node.js Buffer API with browser-compatible alternatives

/**
 * Convert string to base64 (React Native compatible)
 * Replaces Buffer.from(str).toString('base64')
 */
export function stringToBase64(str: string): string {
  try {
    // Use btoa with proper UTF-8 encoding for React Native
    return btoa(unescape(encodeURIComponent(str)));
  } catch (error) {
    console.warn('Base64 encoding failed, using fallback:', error);
    // Fallback: simple character code encoding
    return str.split('').map(char => char.charCodeAt(0).toString(16)).join('');
  }
}

/**
 * Convert base64 to string (React Native compatible)
 * Replaces Buffer.from(base64, 'base64').toString()
 */
export function base64ToString(base64: string): string {
  try {
    // Use atob with proper UTF-8 decoding for React Native
    return decodeURIComponent(escape(atob(base64)));
  } catch (error) {
    console.warn('Base64 decoding failed, using fallback:', error);
    // Fallback: return as-is
    return base64;
  }
}

/**
 * Create cache key from URL (React Native compatible)
 */
export function createCacheKey(prefix: string, url: string): string {
  return `${prefix}${stringToBase64(url)}`;
}

/**
 * Hash string to shorter key (for cache optimization)
 */
export function hashString(str: string): string {
  let hash = 0;
  if (str.length === 0) return hash.toString();
  
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  return Math.abs(hash).toString(36);
}