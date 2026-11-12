// Chooses the image a pose/scene/color change starts from.
//
// A change builds on what the user is looking at, so a scene change keeps the
// pose they just picked. The exception: when the current image came from the
// SAME kind of change (pose after pose), start from the image before that run
// of changes, so the new one replaces the last instead of re-editing an
// already-edited picture (copy-of-a-copy blur).

export interface VariationHistoryRow {
  variation_type: string | null;
  image_url: string | null;
}

/** Pure rule, given the try-on's variation history in creation order. */
export function pickVariationSourceUrl(
  history: VariationHistoryRow[],
  requestedUrl: string,
  variationType: string | null,
): string {
  let index = -1;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i]?.image_url === requestedUrl) { index = i; break; }
  }
  if (index === -1 || !variationType) return requestedUrl;

  while (index > 0 && history[index]?.variation_type === variationType) index -= 1;
  const source = history[index];
  if (source?.variation_type === variationType) return requestedUrl;
  const url = typeof source?.image_url === 'string' ? source.image_url.trim() : '';
  return url || requestedUrl;
}

export async function resolveVariationSourceUrl(
  supabase: any,
  userId: string,
  requestedUrl: string,
  variationType: string | null,
  knownTryonResultId?: string | null,
): Promise<{ url: string; replacedSameType: boolean }> {
  try {
    // New app versions send the try-on id (the canvas may show an older
    // version than the latest saved image); older ones only send the image.
    const lookup = supabase.from('virtual_tryon_results').select('id').eq('user_id', userId);
    const { data: result } = await (knownTryonResultId
      ? lookup.eq('id', knownTryonResultId)
      : lookup.eq('result_image_url', requestedUrl)
    ).limit(1).maybeSingle();
    if (!result?.id) return { url: requestedUrl, replacedSameType: false };

    const { data: history } = await supabase
      .from('virtual_tryon_variations')
      .select('variation_type, image_url')
      .eq('tryon_result_id', result.id)
      .order('created_at', { ascending: true });
    const url = pickVariationSourceUrl(Array.isArray(history) ? history : [], requestedUrl, variationType);
    return { url, replacedSameType: url !== requestedUrl };
  } catch (error) {
    console.warn('⚠️ Could not read the variation history; using the current image:', error);
    return { url: requestedUrl, replacedSameType: false };
  }
}
