import { ChatIntent } from '../../types/chat';

const capitalizeWord = (value: string): string => {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
};

const formatListSummary = (values?: string[], limit = 4): string | undefined => {
  if (!values || values.length === 0) return undefined;
  const unique = Array.from(new Set(values.filter(Boolean)));
  if (!unique.length) return undefined;

  return unique
    .slice(0, limit)
    .map(entry => entry.split(' ').map(capitalizeWord).join(' '))
    .join(', ');
};

export const buildIntentSummary = (intent: ChatIntent | null | undefined): string | undefined => {
  if (!intent) return undefined;

  const parts: string[] = [];

  if (intent.mainItem) {
    parts.push(`Primary item: ${capitalizeWord(intent.mainItem)}`);
  }

  if (intent.occasion) {
    parts.push(`Occasion: ${intent.occasion.split(' ').map(capitalizeWord).join(' ')}`);
  }

  const styleSummary = formatListSummary(intent.styleVibes);
  if (styleSummary) {
    parts.push(`Style direction: ${styleSummary}`);
  }

  const paletteSummary = formatListSummary(intent.palette);
  if (paletteSummary) {
    parts.push(`Preferred colors: ${paletteSummary}`);
  }

  const accessorySummary = formatListSummary(intent.secondaryItems);
  if (accessorySummary) {
    parts.push(`Supporting pieces in scope: ${accessorySummary}`);
  }

  const fitSummary = formatListSummary(intent.fitNotes);
  if (fitSummary) {
    parts.push(`Fit notes: ${fitSummary}`);
  }

  const brandSummary = formatListSummary(intent.brandPreferences, 3);
  if (brandSummary) {
    parts.push(`Brand cues: ${brandSummary}`);
  }

  if (intent.budget) {
    parts.push(`Budget: ${intent.budget}`);
  }

  if (!parts.length) return undefined;
  return parts.join('\n');
};
