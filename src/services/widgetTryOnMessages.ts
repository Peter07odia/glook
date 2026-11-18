import type { WidgetTryOnSelection } from './widgetTryOnSelection';

export interface WidgetTryOnIssue {
  title: string;
  message: string;
}

export interface WidgetTryOnStateLike {
  status: string | null;
  errorCode: string | null;
  errorMessage?: string | null;
}

export function describeWidgetTryOnSelectionIssue(
  selection: WidgetTryOnSelection,
): WidgetTryOnIssue | null {
  if (selection.canGenerate) return null;

  if (selection.missingImageItems.length > 0) {
    return {
      title: 'Item image required',
      message: `Add a usable image for ${formatReadableList(selection.missingImageItems)}. Open Edit outfit and replace or re-save ${selection.missingImageItems.length === 1 ? 'that item' : 'those items'} before enabling try-on.`,
    };
  }

  if (selection.duplicateSlots.length > 0) {
    return {
      title: 'Choose one core outfit',
      message: `Remove the conflicting selection: ${formatReadableList(selection.duplicateSlots)}. Keep one matching set or dress, or one top with one pair of bottoms, plus shoes.`,
    };
  }

  return {
    title: 'Complete the outfit first',
    message: buildMissingSlotMessage(selection.missingSlots),
  };
}

export function describeWidgetTryOnState(
  state: WidgetTryOnStateLike,
): WidgetTryOnIssue | null {
  if (!state.errorCode && state.status !== 'needs_action' && state.status !== 'failed') {
    return null;
  }

  switch (state.errorCode) {
    case 'INCOMPLETE_CORE_OUTFIT':
      return {
        title: 'Planned outfit is incomplete',
        message: 'Use a matching set or dress, or both a top and bottoms, and include shoes. Then save the outfit and turn widget try-on on again.',
      };
    case 'MISSING_ITEM_IMAGE': {
      const itemName = extractMissingImageItemName(state.errorMessage);
      return {
        title: 'An item image could not be used',
        message: itemName
          ? `${itemName} has no usable image. Open Edit outfit and replace or re-save that item before trying again.`
          : 'At least one planned garment has no usable image. Open Edit outfit and replace or re-save any item without a clear image.',
      };
    }
    case 'SOURCE_IMAGE_FETCH_FAILED':
    case 'SOURCE_IMAGE_UNAVAILABLE':
    case 'SOURCE_IMAGE_NOT_AN_IMAGE':
    case 'SOURCE_IMAGE_EMPTY':
      return {
        title: 'A garment image is unavailable',
        message: 'One selected garment image could not be loaded. Open Edit outfit, replace that item with a wardrobe image that still opens, and try again.',
      };
    case 'MISSING_PRIMARY_CUSTOM_AVATAR':
      return {
        title: 'Primary avatar required',
        message: 'Open Try On and choose or create a primary custom avatar. Daily planner try-ons cannot use the default model.',
      };
    case 'TRYON_LIMIT_EXCEEDED':
    case 'NO_USAGE_BALANCE':
      return {
        title: 'Try-on credit required',
        message: 'You need an available try-on credit before this planned look can be generated.',
      };
    case 'TRYON_DAILY_RATE_LIMIT':
      return {
        title: 'Daily try-on limit reached',
        message: 'This look is saved, but today’s try-on limit has been reached. Try again after the daily limit resets.',
      };
    case 'TRYON_HOURLY_RATE_LIMIT':
      return {
        title: 'Too many try-ons right now',
        message: 'Wait a little while, then turn widget try-on off and on to retry this planned look.',
      };
    case 'OUTFIT_CHANGED_AFTER_GENERATION':
    case 'STALE_OUTFIT_VERSION':
      return {
        title: 'The planned outfit changed',
        message: 'The outfit changed after its try-on was queued. Use Update try-on to generate the latest version.',
      };
    case 'WIDGET_TRYON_DISABLED':
      return null;
    case 'INVALID_OUTFIT_SNAPSHOT':
    case 'PLANNED_OUTFIT_NOT_FOUND':
      return {
        title: 'Planned outfit needs to be saved again',
        message: 'The saved outfit data could not be read. Open Edit outfit, confirm the items, and save the look again.',
      };
    case 'GEMINI_CONTENT_BLOCKED':
      return {
        title: 'This look could not be generated',
        message: 'The image service could not process one of the selected images. Replace that item or avatar with a clear, appropriate image and retry.',
      };
    case 'GEMINI_HIGH_DEMAND':
      return {
        title: 'Try-on service is busy',
        message: 'The generation service is temporarily busy. Your outfit is still saved; try again in a few minutes.',
      };
    default:
      return {
        title: 'Planned try-on could not finish',
        message: 'Your outfit is still saved. Confirm that every core garment has a usable image, then turn widget try-on off and on to retry.',
      };
  }
}

function buildMissingSlotMessage(missingSlots: string[]): string {
  if (missingSlots.length === 0) {
    return 'Use one matching set or dress, or one top with one pair of bottoms, plus shoes.';
  }
  return `This look still needs ${formatReadableList(missingSlots)}. A complete look uses a matching set or dress, or both a top and bottoms, plus shoes.`;
}

function extractMissingImageItemName(message: string | null | undefined): string | null {
  const normalized = String(message || '').trim();
  const legacyMatch = normalized.match(/^(.{1,120}) (?:is missing|needs) an image for widget try-on\.$/);
  if (legacyMatch?.[1]) return legacyMatch[1].trim();
  const currentMatch = normalized.match(/^Widget try-on needs a usable image for (.{1,120})\.$/);
  return currentMatch?.[1]?.trim() || null;
}

function formatReadableList(values: string[]): string {
  if (values.length <= 1) return values[0] || 'the required pieces';
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`;
}

/** What the planner offers as the next step for a widget try-on problem. */
export type WidgetTryOnFixAction = 'enable' | 'edit' | 'avatar' | 'update';

export interface WidgetTryOnGuidance extends WidgetTryOnIssue {
  action?: WidgetTryOnFixAction;
}

const EDIT_FIX_CODES = new Set([
  'INCOMPLETE_CORE_OUTFIT',
  'MISSING_ITEM_IMAGE',
  'SOURCE_IMAGE_FETCH_FAILED',
  'SOURCE_IMAGE_UNAVAILABLE',
  'SOURCE_IMAGE_NOT_AN_IMAGE',
  'SOURCE_IMAGE_EMPTY',
  'INVALID_OUTFIT_SNAPSHOT',
  'PLANNED_OUTFIT_NOT_FOUND',
  'GEMINI_CONTENT_BLOCKED',
]);

/**
 * The single message the planner shows for a day's widget try-on, plus the
 * button that fixes it. When the user arrived by tapping the widget, a day
 * whose "Widget try-on" switch is off is the most common reason nothing was
 * generated, so it is explained even though the server records no error.
 */
export function resolveWidgetTryOnGuidance(input: {
  state: WidgetTryOnStateLike;
  toggleOn: boolean;
  selectionIssue: WidgetTryOnIssue | null;
  openedFromWidget: boolean;
}): WidgetTryOnGuidance | null {
  if (input.openedFromWidget && !input.toggleOn) {
    if (input.selectionIssue) return { ...input.selectionIssue, action: 'edit' };
    return {
      title: 'Widget try-on is off for this day',
      message: 'Your Daily Fit widget only creates a try-on for days with Widget try-on turned on. Turn it on to generate this look.',
      action: 'enable',
    };
  }
  const issue = describeWidgetTryOnState(input.state);
  if (!issue) return null;
  const code = input.state.errorCode || '';
  if (EDIT_FIX_CODES.has(code)) return { ...issue, action: 'edit' };
  if (code === 'MISSING_PRIMARY_CUSTOM_AVATAR') return { ...issue, action: 'avatar' };
  if (code === 'OUTFIT_CHANGED_AFTER_GENERATION' || code === 'STALE_OUTFIT_VERSION') return { ...issue, action: 'update' };
  return issue;
}
