import NetInfo from '@react-native-community/netinfo';
import { debugLog, verboseLogsEnabled } from './debugLogging';

// Network debugging for development
export class NetworkDebugger {
  private static requestCount = 0;
  private static errorCount = 0;
  private static startTime = Date.now();
  private static lastWarningAt = -Infinity;

  static logRequest(url: string, success: boolean = true) {
    if (!__DEV__) return;
    
    this.requestCount++;
    if (!success) this.errorCount++;
    
    const ratio = this.errorCount / this.requestCount;
    const elapsed = (Date.now() - this.startTime) / 1000;
    
    if (ratio > 0.5 && this.requestCount > 10 && Date.now() - this.lastWarningAt >= 60000) {
      this.lastWarningAt = Date.now();
      console.warn(`🚨 HIGH ERROR RATE: ${(ratio * 100).toFixed(1)}% failures (${this.errorCount}/${this.requestCount}) in ${elapsed.toFixed(1)}s`);
    }
  }

  static async checkNetworkHealth(): Promise<void> {
    if (!__DEV__ || !verboseLogsEnabled) return;
    
    try {
      const netState = await NetInfo.fetch();
      debugLog('📶 Network State:', {
        connected: netState.isConnected,
        type: netState.type,
        strength: netState.type === 'wifi' ? netState.details?.strength : 'unknown'
      });
    } catch (error) {
      console.error('Failed to check network state:', error);
    }
  }

  static reset() {
    this.requestCount = 0;
    this.errorCount = 0;
    this.startTime = Date.now();
    this.lastWarningAt = -Infinity;
  }
}

// Development-only network monitoring
if (__DEV__ && verboseLogsEnabled && process.env.NODE_ENV !== 'test') {
  // Check network health every 30 seconds
  setInterval(() => {
    NetworkDebugger.checkNetworkHealth();
  }, 30000);
}
