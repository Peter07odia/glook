import type { PlannedDay, PlannedOutfit } from '../features/planner/types';
import { supabase } from '../lib/supabase';
import { computeWidgetTryOnSchedule } from './dailyWidgetTryOnScheduling';
import { reloadDailyFitWidget, setDailyFitWidgetSnapshot } from './widgetBridge';
import { normalizePlannedOutfit } from '../features/planner/plannerSnapshot';
import { buildWidgetTryOnFingerprint, selectWidgetTryOnItems } from './widgetTryOnSelection';

export interface UpsertApprovedOutfitInput {
  userId: string;
  dateKey: string;
  outfit: PlannedOutfit;
  timezone?: string;
  widgetTryOnEnabled: boolean;
  now?: Date;
}

const resolveTimezone = (timezone?: string) => {
  if (timezone) return timezone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
};

class PlannedOutfitService {
  async upsertApprovedOutfit({
    userId,
    dateKey,
    outfit,
    timezone,
    widgetTryOnEnabled,
    now,
  }: UpsertApprovedOutfitInput) {
    const resolvedTimezone = resolveTimezone(timezone);
    const normalizedOutfit = normalizePlannedOutfit(outfit);
    const tryOnSelection = selectWidgetTryOnItems(normalizedOutfit);
    const effectiveWidgetTryOnEnabled = widgetTryOnEnabled && tryOnSelection.canGenerate;
    if (normalizedOutfit.widgetTryOnEnabled !== effectiveWidgetTryOnEnabled) {
      normalizedOutfit.widgetTryOnEnabled = effectiveWidgetTryOnEnabled;
    }
    const schedule = computeWidgetTryOnSchedule({
      dateKey,
      timezone: resolvedTimezone,
      now,
    });

    const payload = {
      user_id: userId,
      date: dateKey,
      timezone: resolvedTimezone,
      outfit_snapshot: normalizedOutfit,
      tryon_input_fingerprint: buildWidgetTryOnFingerprint(normalizedOutfit),
      widget_tryon_enabled: effectiveWidgetTryOnEnabled,
      scheduled_generation_at: schedule.generationAt.toISOString(),
      reveal_at: schedule.revealAt.toISOString(),
      notification_at: schedule.notificationAt.toISOString(),
      approved_at: (now ?? new Date()).toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await (supabase as any)
      .from('planned_outfits')
      .upsert(payload, { onConflict: 'user_id,date' })
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to save planned outfit: ${error.message}`);
    }

    await setDailyFitWidgetSnapshot({
      date: dateKey,
      status: effectiveWidgetTryOnEnabled ? 'scheduled' : 'needs_action',
      outfit: normalizedOutfit,
      scheduledGenerationAt: schedule.generationAt.toISOString(),
      revealAt: schedule.revealAt.toISOString(),
    });
    await reloadDailyFitWidget();

    return data;
  }

  /**
   * Reads every planned outfit for a user from the cloud and maps it into the
   * planner store's day shape. Returns an empty map on error so calendar
   * hydration can silently fall back to the local AsyncStorage cache.
   */
  async fetchPlannedOutfits(userId: string): Promise<Record<string, PlannedDay>> {
    const { data, error } = await (supabase as any)
      .from('planned_outfits')
      .select('date, outfit_snapshot')
      .eq('user_id', userId);

    if (error || !Array.isArray(data)) {
      return {};
    }

    return data.reduce<Record<string, PlannedDay>>((acc, row: any) => {
      if (!row?.date || !row?.outfit_snapshot) {
        return acc;
      }
      acc[row.date] = {
        date: row.date,
        outfit: normalizePlannedOutfit(row.outfit_snapshot as PlannedOutfit),
      };
      return acc;
    }, {});
  }

  async getWidgetTryOnState(input: { userId: string; dateKey: string }): Promise<{
    status: string | null;
    errorCode: string | null;
  }> {
    const { data: planned, error: plannedError } = await (supabase as any)
      .from('planned_outfits')
      .select('id,outfit_version')
      .eq('user_id', input.userId)
      .eq('date', input.dateKey)
      .maybeSingle();
    if (plannedError || !planned) return { status: null, errorCode: null };

    const { data: job, error: jobError } = await (supabase as any)
      .from('widget_tryon_jobs')
      .select('status,error_code')
      .eq('planned_outfit_id', planned.id)
      .eq('outfit_version', planned.outfit_version)
      .maybeSingle();
    if (jobError || !job) return { status: null, errorCode: null };

    return {
      status: job.status || null,
      errorCode: job.error_code || null,
    };
  }

  async requestWidgetTryOnRegeneration(input: { userId: string; dateKey: string }) {
    const { error } = await (supabase as any)
      .from('planned_outfits')
      .update({ tryon_regeneration_requested_at: new Date().toISOString() })
      .eq('user_id', input.userId)
      .eq('date', input.dateKey);
    if (error) {
      throw new Error(`Failed to request an updated widget try-on: ${error.message}`);
    }

    await setDailyFitWidgetSnapshot({
      date: input.dateKey,
      status: 'scheduled',
    });
    await reloadDailyFitWidget();
  }

  async deleteApprovedOutfit(input: { userId: string; dateKey: string }) {
    const { error } = await (supabase as any)
      .from('planned_outfits')
      .delete()
      .eq('user_id', input.userId)
      .eq('date', input.dateKey);

    if (error) {
      throw new Error(`Failed to remove planned outfit: ${error.message}`);
    }

    await setDailyFitWidgetSnapshot({
      date: input.dateKey,
      status: 'no_plan',
      outfit: null,
    });
    await reloadDailyFitWidget();
  }
}

export const plannedOutfitService = new PlannedOutfitService();
