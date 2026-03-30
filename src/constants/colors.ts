export const colors = {
  primary: '#111827',
  primaryLight: '#F9FAFB',
  primaryDark: '#111827',
  secondary: '#6B7280',
  text: {
    primary: '#111827',
    secondary: '#6B7280',
    tertiary: '#9CA3AF',
  },
  textSecondary: '#6B7280',
  background: {
    main: '#FFFFFF',
    off: '#F9FAFB',
    light: '#FFFFFF',
    card: '#FFFFFF',
  },
  surface: '#FFFFFF',
  surfaceVariant: '#F9FAFB',
  border: {
    light: '#E5E7EB',
  },
  success: '#34C759',
  error: '#FF3B30',
  white: '#FFFFFF',
  black: '#000000',
} as const;

export type ColorKeys = keyof typeof colors; 
