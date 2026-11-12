// Pose/scene/color changes are saved to the try-on BY THE SERVER, so a finished
// image is never lost when iOS suspends the app and drops the connection while
// it waits. Saving is idempotent per requestId: a retry or a second request
// with the same id returns the existing row instead of adding another.

export type PersistedVariationType = 'pose' | 'scene' | 'color' | 'angle';

export interface PersistVariationInput {
  userId: string;
  tryonResultId: string;
  requestId: string;
  variationType: PersistedVariationType;
  variationValue: string | null;
  imageUrl: string;
  metadata?: Record<string, unknown> | null;
}

const VARIATION_TYPES = new Set<PersistedVariationType>(['pose', 'scene', 'color', 'angle']);

export function normalizePersistRequest(body: Record<string, any>): {
  tryonResultId: string;
  requestId: string;
} | null {
  if (body?.persistResult !== true) return null;
  const tryonResultId = typeof body.tryonResultId === 'string' ? body.tryonResultId.trim() : '';
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
  // Bounded so a client cannot store arbitrary-length keys.
  if (!tryonResultId || !requestId || requestId.length > 100) return null;
  return { tryonResultId, requestId };
}

export function variationTypeFromRequest(body: Record<string, any>): PersistedVariationType | null {
  const declared = body?.variationType;
  if (typeof declared === 'string' && VARIATION_TYPES.has(declared as PersistedVariationType)) {
    return declared as PersistedVariationType;
  }
  if (body?.targetPose) return 'pose';
  if (body?.targetScene) return 'scene';
  if (body?.targetColor) return 'color';
  if (body?.targetAngle) return 'angle';
  return null;
}

export async function findPersistedVariation(
  supabase: any,
  tryonResultId: string,
  requestId: string,
): Promise<Record<string, any> | null> {
  const { data } = await supabase
    .from('virtual_tryon_variations')
    .select('*')
    .eq('tryon_result_id', tryonResultId)
    .eq('metadata->>request_id', requestId)
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function userOwnsTryOnResult(
  supabase: any,
  userId: string,
  tryonResultId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from('virtual_tryon_results')
    .select('id')
    .eq('id', tryonResultId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data?.id);
}

export async function persistVariation(
  supabase: any,
  input: PersistVariationInput,
): Promise<Record<string, any>> {
  const existing = await findPersistedVariation(supabase, input.tryonResultId, input.requestId);
  if (existing) return existing;

  const { data: row, error: insertError } = await supabase
    .from('virtual_tryon_variations')
    .insert({
      user_id: input.userId,
      tryon_result_id: input.tryonResultId,
      variation_type: input.variationType,
      variation_value: input.variationValue,
      image_url: input.imageUrl,
      metadata: { ...(input.metadata ?? {}), request_id: input.requestId },
    })
    .select()
    .single();
  if (insertError) throw new Error(`Failed to save variation: ${insertError.message}`);

  const { error: updateError } = await supabase
    .from('virtual_tryon_results')
    .update({
      result_image_url: input.imageUrl,
      updated_at: new Date().toISOString(),
      supports_variations: true,
    })
    .eq('id', input.tryonResultId)
    .eq('user_id', input.userId);
  if (updateError) throw new Error(`Failed to update try-on image: ${updateError.message}`);

  return row;
}
