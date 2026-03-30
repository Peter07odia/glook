const INTRO_PERIOD_DAYS = 30;
const FREE_TRYON_INTRO = 10;
const FREE_TRYON_STANDARD = 5;
const TIER_CONFIG = {
  free: {
    name: 'Free',
    monthlyTryOnCredits: FREE_TRYON_STANDARD,
    monthlyVideoCredits: 0,
    hourlyTryOnThrottle: 3,
    dailyTryOnCap: 10
  },
  starter: {
    name: 'Starter',
    monthlyTryOnCredits: 60,
    monthlyVideoCredits: 2,
    hourlyTryOnThrottle: 10
  },
  creator_pro: {
    name: 'Creator Pro',
    monthlyTryOnCredits: 200,
    monthlyVideoCredits: 10,
    hourlyTryOnThrottle: 20
  }
};
function startOfUtcMonth(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
}
function endOfUtcMonth(date) {
  const start = startOfUtcMonth(date);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0, 0, 0));
}
function toIso(date) {
  return date.toISOString();
}
function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}
function cloneCounters(counters) {
  if (!counters || typeof counters !== 'object') {
    return {};
  }
  return JSON.parse(JSON.stringify(counters));
}
function pruneOldCounters(counters, now) {
  const THRESHOLD_MS = 48 * 60 * 60 * 1000; // retain last 48 hours
  const result = {};
  const nowMs = now.getTime();
  for (const [key, count] of Object.entries(counters)){
    const keyDate = new Date(`${key}:00:00.000Z`);
    if (Number.isFinite(keyDate.getTime()) && nowMs - keyDate.getTime() <= THRESHOLD_MS) {
      result[key] = count;
    }
  }
  return result;
}
function computeDailyCount(counters, now) {
  const dayKey = now.toISOString().substring(0, 10);
  let total = 0;
  for (const [key, count] of Object.entries(counters)){
    if (key.startsWith(dayKey)) {
      total += count;
    }
  }
  return total;
}
function getHourKey(now) {
  return now.toISOString().substring(0, 13);
}
async function fetchProfile(client, userId) {
  const { data, error } = await client.from('profiles').select('id, subscription_tier, signup_at, intro_period_expires_at, current_plan_started_at').eq('id', userId).single();
  if (error || !data) {
    throw new Error(`PROFILE_NOT_FOUND: ${error?.message ?? 'Unknown error'}`);
  }
  return data;
}
async function ensureIntroExpiry(client, profile, now) {
  if (profile.subscription_tier !== 'free') {
    return profile.intro_period_expires_at ?? null;
  }
  if (profile.intro_period_expires_at) {
    return profile.intro_period_expires_at;
  }
  const signupBase = profile.signup_at ? new Date(profile.signup_at) : now;
  const expiresAt = addDays(signupBase, INTRO_PERIOD_DAYS);
  const iso = toIso(expiresAt);
  const { error } = await client.from('profiles').update({
    intro_period_expires_at: iso
  }).eq('id', profile.id);
  if (error) {
    console.warn('⚠️ Failed to persist intro_period_expires_at:', error.message);
  }
  return iso;
}
function resolveTryOnCredits(tier, introActive) {
  if (tier === 'free') {
    return introActive ? FREE_TRYON_INTRO : FREE_TRYON_STANDARD;
  }
  return TIER_CONFIG[tier].monthlyTryOnCredits;
}
async function fetchActiveUsageBalance(client, userId, nowIso) {
  const { data, error } = await client.from('usage_balances').select('*').eq('user_id', userId).lte('period_start', nowIso).gt('period_end', nowIso).maybeSingle();
  if (error) {
    console.error('❌ Failed to fetch usage balance:', error.message);
    throw new Error(`USAGE_FETCH_FAILED: ${error.message}`);
  }
  return data ?? null;
}
function usageNeedsRefresh(usage, tier, introActive) {
  const expectedTryOns = resolveTryOnCredits(tier, introActive);
  const expectedVideos = TIER_CONFIG[tier].monthlyVideoCredits;
  return usage.tier !== tier || usage.tryon_credits_total !== expectedTryOns || usage.video_credits_total !== expectedVideos;
}
async function refreshUsageTotals(client, usage, tier, introActive) {
  const expectedTryOns = resolveTryOnCredits(tier, introActive);
  const expectedVideos = TIER_CONFIG[tier].monthlyVideoCredits;
  const updatePayload = {
    tier,
    tryon_credits_total: Math.max(expectedTryOns, usage.tryon_credits_used),
    video_credits_total: Math.max(expectedVideos, usage.video_credits_used),
    updated_at: toIso(new Date())
  };
  const { data, error } = await client.from('usage_balances').update(updatePayload).eq('id', usage.id).select('*').single();
  if (error || !data) {
    console.error('❌ Failed to refresh usage totals:', error?.message ?? 'unknown');
    throw new Error(`USAGE_REFRESH_FAILED: ${error?.message ?? 'Unknown error'}`);
  }
  return data;
}
async function createUsageBalance(client, userId, tier, introActive, periodStart, periodEnd) {
  const now = new Date();
  const usagePayload = {
    user_id: userId,
    tier,
    period_start: toIso(periodStart),
    period_end: toIso(periodEnd),
    tryon_credits_total: resolveTryOnCredits(tier, introActive),
    tryon_credits_used: 0,
    video_credits_total: TIER_CONFIG[tier].monthlyVideoCredits,
    video_credits_used: 0,
    hourly_tryon_counters: {},
    metadata: {},
    created_at: toIso(now),
    updated_at: toIso(now)
  };
  const { data, error } = await client.from('usage_balances').insert(usagePayload).select('*').single();
  if (error || !data) {
    console.error('❌ Failed to create usage balance:', error?.message ?? 'unknown');
    throw new Error(`USAGE_CREATE_FAILED: ${error?.message ?? 'Unknown error'}`);
  }
  return data;
}
async function ensureUsageBalance(client, profile, now) {
  const nowIso = toIso(now);
  const periodStart = startOfUtcMonth(now);
  const periodEnd = endOfUtcMonth(now);
  const introExpiryIso = await ensureIntroExpiry(client, profile, now);
  const introActive = profile.subscription_tier === 'free' && introExpiryIso !== null && now < new Date(introExpiryIso);
  let usage = await fetchActiveUsageBalance(client, profile.id, nowIso);
  if (!usage) {
    usage = await createUsageBalance(client, profile.id, profile.subscription_tier, introActive, periodStart, periodEnd);
  } else if (usageNeedsRefresh(usage, profile.subscription_tier, introActive)) {
    usage = await refreshUsageTotals(client, usage, profile.subscription_tier, introActive);
  }
  return {
    usage,
    introActive
  };
}
export async function consumeTryOnCredit(client, userId, options = {}) {
  const now = options.now ?? new Date();
  const profile = await fetchProfile(client, userId);
  const { usage, introActive } = await ensureUsageBalance(client, profile, now);
  const tierConfig = TIER_CONFIG[profile.subscription_tier];
  if (usage.tryon_credits_used >= usage.tryon_credits_total) {
    throw new Error('TRYON_LIMIT_EXCEEDED');
  }
  const counters = pruneOldCounters(cloneCounters(usage.hourly_tryon_counters), now);
  const hourKey = getHourKey(now);
  const hourCount = counters[hourKey] ?? 0;
  if (hourCount >= tierConfig.hourlyTryOnThrottle) {
    throw new Error('TRYON_HOURLY_RATE_LIMIT');
  }
  if (tierConfig.dailyTryOnCap !== undefined) {
    const dayTotal = computeDailyCount(counters, now);
    if (dayTotal >= tierConfig.dailyTryOnCap) {
      throw new Error('TRYON_DAILY_RATE_LIMIT');
    }
  }
  const updatedCounters = {
    ...counters,
    [hourKey]: hourCount + 1
  };
  const updatedUsed = usage.tryon_credits_used + 1;
  const nowIso = toIso(now);
  const { data, error } = await client.from('usage_balances').update({
    tryon_credits_used: updatedUsed,
    hourly_tryon_counters: updatedCounters,
    updated_at: nowIso
  }).eq('id', usage.id).select('*').single();
  if (error || !data) {
    console.error('❌ Failed to consume try-on credit:', error?.message ?? 'unknown');
    throw new Error(`TRYON_CONSUME_FAILED: ${error?.message ?? 'Unknown error'}`);
  }
  const reloaded = data;
  return {
    usageId: usage.id,
    tier: profile.subscription_tier,
    introPeriodActive: introActive,
    previousUsed: usage.tryon_credits_used,
    previousCounters: counters,
    newUsed: reloaded.tryon_credits_used,
    newCounters: updatedCounters,
    reservationTimestamp: nowIso,
    remainingCredits: Math.max(reloaded.tryon_credits_total - reloaded.tryon_credits_used, 0)
  };
}
export async function refundTryOnCredit(client, reservation) {
  const { usageId, previousCounters, previousUsed } = reservation;
  const nowIso = toIso(new Date());
  const { error } = await client.from('usage_balances').update({
    tryon_credits_used: previousUsed,
    hourly_tryon_counters: previousCounters,
    updated_at: nowIso
  }).eq('id', usageId);
  if (error) {
    console.error('⚠️ Failed to refund try-on credit:', error.message);
  }
}
