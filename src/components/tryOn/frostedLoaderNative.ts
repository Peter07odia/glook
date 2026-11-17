import { TurboModuleRegistry } from 'react-native';

// A phone running an older development binary must remain usable until rebuilt.
// Do not evaluate Skia's enforcing native import unless its module is present.
export const frostedLoaderNative: typeof import('./SkiaTryOnLoadingSurface') | null =
  TurboModuleRegistry.get('RNSkiaModule')
    ? require('./SkiaTryOnLoadingSurface')
    : null;
