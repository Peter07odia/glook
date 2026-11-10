// Diagnostics are opt-in. Warnings and errors must use their own log methods.
export const verboseLogsEnabled = process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';
export const pipelineLogsEnabled = verboseLogsEnabled
  || process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true';

export function debugLog(...args: unknown[]): void {
  if (__DEV__ && verboseLogsEnabled) console.debug(...args);
}
