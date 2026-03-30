import { supabase } from '../lib/supabase';
import { Profile } from '../types/database.types';

type GenderOption = Profile['gender'] | string | null | undefined;

type NullableRecord = Record<string, any> | null | undefined;

export interface ProfilePartialUpdate {
  gender?: GenderOption;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  phone_number?: string | null;
  date_of_birth?: string | null;
  stylePreferences?: {
    styles?: string[] | null;
    fitPreference?: string | null;
    budgetRange?: string | null;
    [key: string]: any;
  };
  clothingSizes?: {
    tops?: string | null;
    bottoms?: string | null;
    shoes?: string | null;
    [key: string]: any;
  } | null;
  bodyMeasurements?: {
    bust?: string | number | null;
    waist?: string | number | null;
    hips?: string | number | null;
    [key: string]: any;
  } | null;
  preferredBrands?: string[] | null;
  onboardingCompleted?: boolean;
}

const isRecord = (value: NullableRecord): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const normalizeProfileGender = (gender: GenderOption): Profile['gender'] | null => {
  if (!gender) {
    return null;
  }

  const normalized = String(gender).trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  if (['male', 'm', 'men'].includes(normalized)) {
    return 'male';
  }

  if (['female', 'f', 'women', 'woman'].includes(normalized)) {
    return 'female';
  }

  if (['non-binary', 'nonbinary', 'nb'].includes(normalized)) {
    return 'non-binary';
  }

  if (['prefer-not-to-say', 'prefer_not_to_say', 'prefer not to say'].includes(normalized)) {
    return 'prefer-not-to-say';
  }

  // Treat "other" as non-binary for inclusivity
  if (normalized === 'other') {
    return 'non-binary';
  }

  return null;
};

const mergeJsonField = (
  existing: NullableRecord,
  incoming?: NullableRecord | null
): Record<string, any> | null => {
  const base = isRecord(existing) ? { ...existing } : {};
  if (!incoming || !isRecord(incoming)) {
    return Object.keys(base).length > 0 ? base : null;
  }

  return { ...base, ...incoming };
};

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!userId) {
    return null;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('❌ Failed to fetch profile:', error);
    return null;
  }

  return data;
}

export async function upsertProfile(
  userId: string,
  email: string | null | undefined,
  updates: ProfilePartialUpdate
): Promise<Profile | null> {
  if (!userId) {
    throw new Error('Cannot update profile without user ID');
  }

  const existing = await fetchProfile(userId);

  const normalizedGender = updates.gender !== undefined
    ? normalizeProfileGender(updates.gender)
    : existing?.gender ?? null;

  const existingStyle = isRecord(existing?.style_preferences) ? existing?.style_preferences : {};
  const existingSizes = isRecord(existing?.clothing_sizes) ? existing?.clothing_sizes : {};
  const existingMeasurements = isRecord(existing?.body_measurements) ? existing?.body_measurements : {};

  let stylePreferences = mergeJsonField(existingStyle, updates.stylePreferences);

  if (updates.stylePreferences && !('styles' in updates.stylePreferences) && Array.isArray(existingStyle?.styles)) {
    stylePreferences = {
      ...(stylePreferences ?? {}),
      styles: existingStyle.styles,
    };
  }

  const clothingSizes = mergeJsonField(existingSizes, updates.clothingSizes);
  const bodyMeasurements = mergeJsonField(existingMeasurements, updates.bodyMeasurements);

  const nextBrands = updates.preferredBrands !== undefined
    ? updates.preferredBrands ?? []
    : Array.isArray(existing?.preferred_brands)
      ? existing?.preferred_brands
      : isRecord(existing?.preferred_brands) && Array.isArray(existing?.preferred_brands?.items)
        ? existing?.preferred_brands?.items
        : [];

  const resolvedEmail = email ?? existing?.email ?? null;

  if (!resolvedEmail) {
    console.warn('⚠️ Upserting profile without email, using placeholder address.');
  }

  const payload: any = {
    id: userId,
    email: resolvedEmail ?? 'unknown@colors-of-life.local',
    full_name: updates.full_name ?? existing?.full_name ?? null,
    username: updates.username ?? existing?.username ?? null,
    avatar_url: updates.avatar_url ?? existing?.avatar_url ?? null,
    phone_number: updates.phone_number ?? existing?.phone_number ?? null,
    date_of_birth: updates.date_of_birth ?? existing?.date_of_birth ?? null,
    gender: normalizedGender,
    style_preferences: stylePreferences ?? null,
    clothing_sizes: clothingSizes ?? null,
    body_measurements: bodyMeasurements ?? null,
    preferred_brands: nextBrands,
    onboarding_completed: updates.onboardingCompleted ?? existing?.onboarding_completed ?? false,
    updated_at: new Date().toISOString(),
  };

  if (!existing) {
    payload.created_at = new Date().toISOString();
    payload.subscription_tier = 'free';
    payload.is_premium = false;
    payload.notification_preferences = {};
    payload.privacy_settings = {};
    payload.style_preferences = payload.style_preferences ?? {};
    payload.clothing_sizes = payload.clothing_sizes ?? {};
    payload.body_measurements = payload.body_measurements ?? {};
    payload.preferred_brands = payload.preferred_brands ?? [];
  }

  const { data, error } = await supabase
    .from('profiles')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    console.error('❌ Failed to upsert profile:', error);
    throw error;
  }

  return data;
}

export const extractStylePreferences = (profile?: Profile | null) => {
  const stylePrefs = isRecord(profile?.style_preferences) ? profile?.style_preferences : {};
  return {
    styles: Array.isArray(stylePrefs?.styles) ? stylePrefs.styles : [],
    fitPreference: stylePrefs?.fitPreference ?? null,
    budgetRange: stylePrefs?.budgetRange ?? null,
  };
};

export const extractClothingSizes = (profile?: Profile | null) => {
  const sizes = isRecord(profile?.clothing_sizes) ? profile?.clothing_sizes : {};
  return {
    tops: sizes?.tops ?? null,
    bottoms: sizes?.bottoms ?? null,
    shoes: sizes?.shoes ?? null,
  };
};

export const extractBodyMeasurements = (profile?: Profile | null) => {
  const measurements = isRecord(profile?.body_measurements) ? profile?.body_measurements : {};
  return {
    bust: measurements?.bust ?? null,
    waist: measurements?.waist ?? null,
    hips: measurements?.hips ?? null,
  };
};

export const extractPreferredBrands = (profile?: Profile | null): string[] => {
  if (!profile) {
    return [];
  }

  if (Array.isArray(profile.preferred_brands)) {
    return profile.preferred_brands;
  }

  if (isRecord(profile.preferred_brands) && Array.isArray(profile.preferred_brands.items)) {
    return profile.preferred_brands.items;
  }

  return [];
};

export const extractFavoriteColors = (profile?: Profile | null): string[] => {
  const value = profile?.favorite_colors;

  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }

  if (isRecord(value) && Array.isArray(value.items)) {
    return value.items.filter((item): item is string => typeof item === 'string');
  }

  return [];
};

export const extractBudgetRange = (profile?: Profile | null) => {
  const styles = extractStylePreferences(profile);
  return styles.budgetRange;
};

export const extractFitPreference = (profile?: Profile | null) => {
  const styles = extractStylePreferences(profile);
  return styles.fitPreference;
};

export const extractStyles = (profile?: Profile | null) => {
  const styles = extractStylePreferences(profile);
  return styles.styles;
};

export const hasCompletedOnboarding = (profile?: Profile | null) => {
  return Boolean(profile?.onboarding_completed);
};
