type WidgetTryOnJobStatus = 'scheduled' | 'processing' | 'ready' | 'needs_action' | 'failed';

type OutfitItem = {
  id?: string;
  name?: string;
  image?: string;
  imageUrl?: string;
  category?: string;
  categoryType?: string;
  source?: string;
  wardrobeItemId?: string;
  ownershipSource?: string;
  acceptedSuggestion?: boolean;
};

type OutfitSnapshot = {
  name?: string;
  items?: OutfitItem[];
  createdAt?: number;
};

type AvatarRow = {
  id: string;
  avatar_url: string;
};

type WidgetAvatarCandidate = {
  avatar_type?: string | null;
  avatar_url?: string | null;
  is_default_model?: boolean | null;
  is_primary?: boolean | null;
  processing_status?: string | null;
};

const ACTION_REQUIRED_CODES = new Set([
  'TRYON_LIMIT_EXCEEDED',
  'TRYON_DAILY_RATE_LIMIT',
  'TRYON_HOURLY_RATE_LIMIT',
  'NO_USAGE_BALANCE',
  'MISSING_PRIMARY_CUSTOM_AVATAR',
  'MISSING_ITEM_IMAGE',
  'INVALID_OUTFIT_SNAPSHOT',
  'INCOMPLETE_CORE_OUTFIT',
]);

export function hasValidInternalSecret(candidate: string | null | undefined, expected: string | null | undefined): boolean {
  return Boolean(candidate && expected && candidate === expected);
}

export function isEligibleWidgetAvatar(avatar: WidgetAvatarCandidate | null | undefined): boolean {
  return Boolean(
    avatar?.avatar_url
    && avatar.is_primary
    && avatar.processing_status === 'completed'
    && avatar.is_default_model === false
    && (avatar.avatar_type === 'custom' || avatar.avatar_type === 'ai_generated')
  );
}

export function isReadyNotificationDue(job: {
  status?: string | null;
  notificationDueAt?: string | null;
  notificationSentAt?: string | null;
}, now = new Date()): boolean {
  if (job.status !== 'ready' || job.notificationSentAt || !job.notificationDueAt) return false;
  const dueAt = Date.parse(job.notificationDueAt);
  return Number.isFinite(dueAt) && dueAt <= now.getTime();
}

export function validateWidgetOutfitItems(outfitSnapshot: OutfitSnapshot | null | undefined): {
  valid: boolean;
  errorCode?: string;
  errorMessage?: string;
} {
  const items = selectWidgetTryOnSnapshotItems(outfitSnapshot);
  if (items.length === 0) {
    return {
      valid: false,
      errorCode: 'INVALID_OUTFIT_SNAPSHOT',
      errorMessage: 'Approved outfit has no items.',
    };
  }

  const categories = new Set<string>(items.map(item => normalizeTryOnCategory(item.categoryType || item.category || item.name || '')).filter((category): category is NonNullable<typeof category> => Boolean(category)));
  const hasOnePieceCore = categories.has('dress') || categories.has('outfit_set');
  const hasSeparateCore = categories.has('top') && categories.has('bottom');
  const hasCore = (hasOnePieceCore || hasSeparateCore) && categories.has('shoes');
  if (!hasCore) {
    return {
      valid: false,
      errorCode: 'INCOMPLETE_CORE_OUTFIT',
      errorMessage: describeMissingCoreOutfit(categories),
    };
  }

  const missingImageItem = items.find((item) => !getItemImageUrl(item));
  if (missingImageItem) {
    const name = missingImageItem.name || 'An outfit item';
    return {
      valid: false,
      errorCode: 'MISSING_ITEM_IMAGE',
      errorMessage: `Widget try-on needs a usable image for ${name}.`,
    };
  }

  return { valid: true };
}

export function classifyTryOnStartFailure(
  failure: { status?: number | null; code?: string | null; error?: string | null },
  retryCount: number,
): { status: WidgetTryOnJobStatus; errorCode: string; retry: boolean } {
  const errorCode = failure.code || inferCodeFromMessage(failure.error) || `HTTP_${failure.status || 500}`;
  if (ACTION_REQUIRED_CODES.has(errorCode)) {
    return { status: 'needs_action', errorCode, retry: false };
  }

  const shouldRetry = retryCount < 1;
  return {
    status: shouldRetry ? 'scheduled' : 'failed',
    errorCode,
    retry: shouldRetry,
  };
}

export function buildWidgetTryOnRequest(input: {
  userId: string;
  jobId: string;
  plannedOutfitId: string;
  outfitVersion: number;
  date: string;
  avatar: AvatarRow;
  outfitSnapshot: OutfitSnapshot;
}) {
  const clothingItems = selectWidgetTryOnSnapshotItems(input.outfitSnapshot).map((item) => {
    const category = normalizeTryOnCategory(item.categoryType || item.category || item.name || '')!;
    return {
      itemId: item.wardrobeItemId || item.id || null,
      imageUrl: getItemImageUrl(item),
      category,
      name: item.name || 'Outfit item',
      inputSource: 'original',
      ...(category === 'bag' ? { accessoryType: widgetAccessoryType(item) } : {}),
    };
  });

  return {
    operation: 'virtual_tryon',
    userId: input.userId,
    avatarId: input.avatar.id,
    avatarUrl: input.avatar.avatar_url,
    workflowMode: 'one_shot_outfit',
    qualityMode: 'fast',
    identityLock: {
      enabled: true,
      strict: true,
      minConfidence: 0.85,
    },
    requestMetadata: {
      source: 'daily_widget',
      widgetJobId: input.jobId,
      plannedOutfitId: input.plannedOutfitId,
      outfitVersion: input.outfitVersion,
      date: input.date,
    },
    clothingItems,
  };
}

// Matches the in-app Try On (src/components/tryOn/accessorySlots.ts).
const MAX_WIDGET_ACCESSORIES = 3;

export function selectWidgetTryOnSnapshotItems(outfitSnapshot: OutfitSnapshot | null | undefined): OutfitItem[] {
  const items = Array.isArray(outfitSnapshot?.items) ? outfitSnapshot!.items! : [];
  const usable = items.filter(item => {
    const category = normalizeTryOnCategory(item.categoryType || item.category || item.name || '');
    if (!category) return false;
    if (item.source === 'suggestion') return item.acceptedSuggestion === true;
    return item.source === 'wardrobe' || item.ownershipSource === 'owned' || Boolean(item.wardrobeItemId);
  });
  const isAccessory = (item: OutfitItem) => normalizeTryOnCategory(item.categoryType || item.category || item.name || '') === 'bag';
  // Accessories are optional finishing pieces: one without a usable image is
  // skipped instead of blocking the whole planned look's try-on.
  const accessories = usable.filter(item => isAccessory(item) && getItemImageUrl(item)).slice(0, MAX_WIDGET_ACCESSORIES);
  return [...usable.filter(item => !isAccessory(item)), ...accessories];
}

// The try-on engine places each accessory by type (bag, glasses, watch...).
const ACCESSORY_TYPE_PATTERNS: Array<[string, RegExp]> = [
  ['bag', /\b(bags?|handbags?|clutch(es)?|purses?|totes?|crossbody|satchels?|backpacks?|bolsos?|carteras?)\b/],
  ['glasses', /\b(sunglasses|glasses|eyewear|spectacles|gafas|lentes|anteojos)\b/],
  ['watch', /\b(watch(es)?|timepieces?|reloj(es)?)\b/],
  ['earrings', /\b(earrings?|hoops?|studs?|aretes?|pendientes)\b/],
  ['necklace', /\b(necklaces?|chains?|pendants?|chokers?|collares|cadenas?)\b/],
  ['bracelet', /\b(bracelets?|bangles?|pulseras?)\b/],
  ['ring', /\b(rings?|anillos?)\b/],
  ['hat', /\b(hats?|caps?|beanies?|fedoras?|berets?|visors?|sombreros?|gorras?)\b/],
  ['belt', /\b(belts?|cinturon(es)?)\b/],
  ['scarf', /\b(scarf|scarves|shawls?|pashminas?|bufandas?)\b/],
];

export function widgetAccessoryType(item: OutfitItem): string {
  for (const source of [item.name, item.categoryType, item.category]) {
    const text = typeof source === 'string' ? source.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : '';
    const match = text && ACCESSORY_TYPE_PATTERNS.find(([, pattern]) => pattern.test(text));
    if (match) return match[0];
  }
  return 'other';
}

export function getActionRequiredNotificationBody(errorCode: string): string {
  if (errorCode === 'TRYON_LIMIT_EXCEEDED' || errorCode === 'NO_USAGE_BALANCE') {
    return 'Your planned look needs a try-on credit before it can be generated.';
  }
  if (errorCode === 'MISSING_PRIMARY_CUSTOM_AVATAR') {
    return "Choose or create a primary custom avatar before today's planned try-on can run.";
  }
  if (errorCode === 'TRYON_DAILY_RATE_LIMIT') {
    return "Today's try-on limit has been reached. Your planned look is still saved.";
  }
  if (errorCode === 'TRYON_HOURLY_RATE_LIMIT') {
    return 'Too many try-ons were requested recently. Wait a little while before trying again.';
  }
  if (errorCode === 'INCOMPLETE_CORE_OUTFIT') {
    return 'Complete the look with a matching set or dress, or a top and bottoms, plus shoes.';
  }
  if (errorCode === 'INVALID_OUTFIT_SNAPSHOT') {
    return 'This planned outfit could not be read. Open it in the planner and save it again.';
  }
  return "One item in today's planned look needs a usable image before try-on.";
}

function describeMissingCoreOutfit(categories: Set<string>): string {
  const hasOnePieceCore = categories.has('dress') || categories.has('outfit_set');
  const hasTop = categories.has('top');
  const hasBottom = categories.has('bottom');
  const hasShoes = categories.has('shoes');

  if (!hasOnePieceCore && !hasTop && !hasBottom) {
    return hasShoes
      ? 'Approved outfit needs a matching set or dress, or both a top and bottoms.'
      : 'Approved outfit needs a matching set or dress, or both a top and bottoms, plus shoes.';
  }

  const missing: string[] = [];
  if (!hasOnePieceCore) {
    if (!hasTop) missing.push('a top');
    if (!hasBottom) missing.push('bottoms');
  }
  if (!hasShoes) missing.push('shoes');

  return `Approved outfit is missing ${formatReadableList(missing)}.`;
}

function formatReadableList(values: string[]): string {
  if (values.length <= 1) return values[0] || 'required clothing';
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`;
}

function getItemImageUrl(item: OutfitItem): string | null {
  const image = item.image || item.imageUrl;
  return typeof image === 'string' && image.trim().length > 0 ? image.trim() : null;
}

function inferCodeFromMessage(message?: string | null): string | null {
  const normalized = String(message || '').toUpperCase();
  if (normalized.includes('TRYON_LIMIT_EXCEEDED')) return 'TRYON_LIMIT_EXCEEDED';
  if (normalized.includes('TRYON_DAILY_RATE_LIMIT')) return 'TRYON_DAILY_RATE_LIMIT';
  if (normalized.includes('TRYON_HOURLY_RATE_LIMIT')) return 'TRYON_HOURLY_RATE_LIMIT';
  if (normalized.includes('NO_USAGE_BALANCE')) return 'NO_USAGE_BALANCE';
  return null;
}

function normalizeTryOnCategory(raw: string): 'outfit_set' | 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag' | null {
  const value = raw.toLowerCase();
  if (value.includes('outfit_set') || value.includes('set')) return 'outfit_set';
  if (value.includes('dress')) return 'dress';
  if (value.includes('bottom') || value.includes('pant') || value.includes('jean') || value.includes('skirt') || value.includes('short')) return 'bottom';
  if (value.includes('outerwear') || value.includes('jacket') || value.includes('coat') || value.includes('blazer')) return 'outerwear';
  if (value.includes('shoe') || value.includes('footwear') || value.includes('sneaker') || value.includes('boot') || value.includes('loafer')) return 'shoes';
  if (value.includes('bag') || value.includes('accessor') || value.includes('jewel')) return 'bag';
  if (value.includes('top') || value.includes('shirt') || value.includes('blouse') || value.includes('sweater') || value.includes('tank')) return 'top';
  return null;
}

/** Push sent when a planned day has "Widget try-on" switched off. */
export function buildWidgetTryOnOffReminder(input: { date: string; isToday: boolean }) {
  const [year, month, day] = input.date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day))
    .toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const when = input.isToday ? "today's" : `${weekday}'s`;
  return {
    title: input.isToday ? "Today's Daily Fit is off" : `${weekday}'s Daily Fit is off`,
    body: `Widget try-on is off for ${when} planned look, so your widget won't show it. Tap to turn it on.`,
    url: `colorsoflife://planner?plannerDate=${input.date}&from=widget`,
  };
}
