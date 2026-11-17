import { supabase } from '../lib/supabase';
import { parseSignatureStyle, type SignatureStyle } from '../features/chat/journeys/model';

/** Stored alongside existing onboarding preferences; no new schema or model-generated writes. */
export class SignatureStyleService {
  private cached = new Map<string, { at: number; style: SignatureStyle | null }>();
  async get(userId: string, force = false): Promise<SignatureStyle | null> {
    if (!userId) return null;
    const cached = this.cached.get(userId);
    if (!force && cached && Date.now() - cached.at < 30_000) return cached.style;
    const { data, error } = await supabase.from('profiles').select('style_preferences').eq('id', userId).maybeSingle();
    if (error) throw new Error('Your style preferences could not load. Please try again.');
    const preferences = data?.style_preferences as Record<string, unknown> | null;
    const style = parseSignatureStyle(preferences?.signatureStyle);
    this.cached.set(userId, { at: Date.now(), style });
    return style;
  }
  async save(userId: string, value: SignatureStyle): Promise<SignatureStyle> {
    const style = parseSignatureStyle(value);
    if (!userId || !style) throw new Error('A signed-in account and a complete style blueprint are required.');
    const { data, error } = await supabase.from('profiles').select('style_preferences,updated_at').eq('id', userId).single();
    if (error) throw new Error('Your style could not be saved. Please try again.');
    const current = data.style_preferences;
    const preferences = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const saved = { ...style, updatedAt: new Date().toISOString() };
    let write = (supabase as any).from('profiles').update({ style_preferences: { ...preferences, signatureStyle: saved }, updated_at: saved.updatedAt }).eq('id', userId);
    // Retry a changed profile instead of overwriting another device's newer preferences.
    write = data.updated_at ? write.eq('updated_at', data.updated_at) : write.is('updated_at', null);
    const { error: writeError } = await write.select('id').single();
    if (writeError) throw new Error('Your style could not be saved. Please try again.');
    this.cached.set(userId, { at: Date.now(), style: saved });
    return saved;
  }
}
export const signatureStyleService = new SignatureStyleService();
