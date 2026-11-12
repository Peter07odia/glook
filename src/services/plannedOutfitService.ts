import type { PlannedDay, PlannedOutfit, WornStatus } from '../features/planner/types';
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
  /** True only when the outfit is newly chosen or edited; clears any previous wear answer. */
  resetWear?: boolean;
}

export interface WidgetTryOnJobState {
  status: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

const resolveTimezone = (timezone?: string) => {
  if (timezone) return timezone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
};

const WORN_STATUSES = new Set<string>(['worn', 'changed', 'skipped']);

const STORAGE_PUBLIC_PREFIX = '/storage/v1/object/public/';

/** Same rewrite as widget-daily-look: serve our storage images through the
 *  resize endpoint so the widget downloads widget-sized derivatives instead
 *  of multi-megabyte try-on PNGs. External URLs pass through unchanged.
 *  resize=contain is required — a single dimension center-crops and visibly
 *  chops the sides off try-on heroes. */
const widgetImageUrl = (url: string | null | undefined, width: number, height: number): string | null => {
  if (!url || typeof url !== 'string') return url ?? null;
  if (!url.includes(STORAGE_PUBLIC_PREFIX)) return url;
  const transformed = url.replace(STORAGE_PUBLIC_PREFIX, '/storage/v1/render/image/public/');
  const separator = transformed.includes('?') ? '&' : '?';
  return `${transformed}${separator}width=${width}&height=${height}&resize=contain&quality=80`;
};

class PlannedOutfitService {
  async upsertApprovedOutfit({
    userId,
    dateKey,
    outfit,
    timezone,
    widgetTryOnEnabled,
    now,
    resetWear,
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

    const runUpsert = (row: Record<string, unknown>) => (supabase as any)
      .from('planned_outfits')
      .upsert(row, { onConflict: 'user_id,date' })
      .select('*')
      .single();

    // A newly chosen or edited outfit must not inherit the previous wear answer.
    let { data, error } = await runUpsert(
      resetWear ? { ...payload, worn_status: null, worn_confirmed_at: null } : payload,
    );
    // Until the worn_status migration is applied, save without the wear columns.
    if (resetWear && error && /worn_status|worn_confirmed_at/.test(error.message || '')) {
      ({ data, error } = await runUpsert(payload));
    }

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
    const queryRows = (columns: string) => (supabase as any)
      .from('planned_outfits')
      .select(columns)
      .eq('user_id', userId);

    let { data, error } = await queryRows('date, outfit_snapshot, worn_status');
    // Until the worn_status migration is applied, load plans without wear data.
    if (error && /worn_status/.test(error.message || '')) {
      ({ data, error } = await queryRows('date, outfit_snapshot'));
    }

    if (error || !Array.isArray(data)) {
      return {};
    }

    return data.reduce<Record<string, PlannedDay>>((acc, row: any) => {
      if (!row?.date || !row?.outfit_snapshot) {
        return acc;
      }
      const outfit = normalizePlannedOutfit(row.outfit_snapshot as PlannedOutfit);
      outfit.wornStatus = WORN_STATUSES.has(row.worn_status) ? (row.worn_status as WornStatus) : undefined;
      acc[row.date] = { date: row.date, outfit };
      return acc;
    }, {});
  }

  async getWidgetTryOnState(input: { userId: string; dateKey: string }): Promise<WidgetTryOnJobState> {
    const { data: planned, error: plannedError } = await (supabase as any)
      .from('planned_outfits')
      .select('id,outfit_version')
      .eq('user_id', input.userId)
      .eq('date', input.dateKey)
      .maybeSingle();
    if (plannedError || !planned) return { status: null, errorCode: null, errorMessage: null };

    const { data: job, error: jobError } = await (supabase as any)
      .from('widget_tryon_jobs')
      .select('status,error_code,error_message')
      .eq('planned_outfit_id', planned.id)
      .eq('outfit_version', planned.outfit_version)
      .maybeSingle();
    if (jobError || !job) return { status: null, errorCode: null, errorMessage: null };

    return {
      status: job.status || null,
      errorCode: job.error_code || null,
      errorMessage: job.error_message || null,
    };
  }

  /**
   * Pulls the day's plan + try-on job + generated result straight from the
   * database and pushes the combined snapshot to the home-screen widget.
   * The iOS widget extension fetches `widget-daily-look` itself on every
   * timeline refresh, but Android RemoteViews only render what the app last
   * pushed — so without this app-side sync the Android widget can never
   * progress past "scheduled" to the finished try-on. Mirrors the status
   * derivation in `supabase/functions/widget-daily-look/index.ts`.
   */
  async syncWidgetDailyLookSnapshot(input: { userId: string; dateKey: string }): Promise<void> {
    const { data: planned, error: plannedError } = await (supabase as any)
      .from('planned_outfits')
      .select('id,date,outfit_snapshot,outfit_version,widget_tryon_enabled,scheduled_generation_at,reveal_at')
      .eq('user_id', input.userId)
      .eq('date', input.dateKey)
      .maybeSingle();
    // Keep the last snapshot on read failures so a flaky network doesn't
    // blank a widget that was showing a valid look.
    if (plannedError) return;

    if (!planned) {
      await setDailyFitWidgetSnapshot({
        date: input.dateKey,
        status: 'no_plan',
        outfit: null,
      });
      return;
    }

    const { data: job } = await (supabase as any)
      .from('widget_tryon_jobs')
      .select('status,tryon_result_id')
      .eq('planned_outfit_id', planned.id)
      .eq('outfit_version', planned.outfit_version)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let resultImageUrl: string | null = null;
    let resultStatus: string | null = null;
    if (job?.tryon_result_id) {
      const { data: result } = await (supabase as any)
        .from('virtual_tryon_results')
        .select('result_image_url,processing_status')
        .eq('id', job.tryon_result_id)
        .eq('user_id', input.userId)
        .maybeSingle();
      resultImageUrl = widgetImageUrl(result?.result_image_url || null, 640, 960);
      resultStatus = result?.processing_status || null;
    }

    const status = resultImageUrl && resultStatus === 'completed'
      ? 'ready'
      : (job?.status || (planned.widget_tryon_enabled ? 'scheduled' : 'needs_action'));

    const outfit = normalizePlannedOutfit(planned.outfit_snapshot as PlannedOutfit);
    await setDailyFitWidgetSnapshot({
      date: planned.date,
      status,
      outfit: {
        ...outfit,
        items: outfit.items.map((item) => ({
          ...item,
          image: item.image ? widgetImageUrl(item.image, 256, 256) ?? item.image : item.image,
        })),
      },
      scheduledGenerationAt: planned.scheduled_generation_at,
      revealAt: planned.reveal_at,
      resultImageUrl,
      tryonResultId: job?.tryon_result_id || null,
    });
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

  async setWornStatus(input: { userId: string; dateKey: string; status: WornStatus }): Promise<void> {
    const { error } = await (supabase as any)
      .from('planned_outfits')
      .update({ worn_status: input.status, worn_confirmed_at: new Date().toISOString() })
      .eq('user_id', input.userId)
      .eq('date', input.dateKey);
    if (error) {
      if (/worn_status|worn_confirmed_at/.test(error.message || '')) {
        throw new Error('Wear tracking is not available yet');
      }
      throw new Error(`Failed to save wear status: ${error.message}`);
    }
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
