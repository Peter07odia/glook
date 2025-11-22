export const colors = {
  primary: '#7928CA',
  primaryLight: '#F5F0FF',
  primaryDark: '#5E17EB',
  secondary: '#FF6F61',
  text: {
    primary: '#1C1C1E',
    secondary: '#8E8E93',
    tertiary: '#C7C7CC',
  },
  textSecondary: '#8E8E93',
  background: {
    main: '#FFFFFF',
    off: '#F8F8F8',
    light: '#FFFFFF',
    card: '#FFFFFF',
  },
  surface: '#FFFFFF',
  surfaceVariant: '#F5F0FF',
  border: {
    light: '#E5E5E7',
  },
  success: '#34C759',
  error: '#FF3B30',
  white: '#FFFFFF',
  black: '#000000',
} as const;

export type ColorKeys = keyof typeof colors; 
