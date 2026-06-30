import { AuthError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

const normalize = (email: string) => email.trim().toLowerCase();

export async function verifySignupOtp(
  email: string,
  token: string,
): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalize(email),
    token,
    type: 'signup',
  });
  return error ? { error } : {};
}

export async function verifyRecoveryOtp(
  email: string,
  token: string,
): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalize(email),
    token,
    type: 'recovery',
  });
  return error ? { error } : {};
}

export async function resendSignupOtp(email: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.resend({ type: 'signup', email: normalize(email) });
  return error ? { error } : {};
}

export async function requestRecoveryOtp(email: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.resetPasswordForEmail(normalize(email));
  return error ? { error } : {};
}

export async function updatePassword(newPassword: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error ? { error } : {};
}
