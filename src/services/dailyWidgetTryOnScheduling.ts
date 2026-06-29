export const DEFAULT_WIDGET_GENERATION_HOUR = 6;
export const DEFAULT_WIDGET_GENERATION_MINUTE = 0;

interface ComputeWidgetTryOnDueAtOptions {
  dateKey: string;
  timezone: string;
  now?: Date;
  hour?: number;
  minute?: number;
}

const parseDateKey = (dateKey: string) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) {
    throw new Error(`Invalid widget date key: ${dateKey}`);
  }
  return { year, month, day };
};

const getTimeZoneOffsetMs = (timeZone: string, date: Date) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const values = Object.fromEntries(
    formatter.formatToParts(date).map(part => [part.type, part.value]),
  );
  const year = Number(values.year);
  const month = Number(values.month);
  const day = Number(values.day);
  const hour = Number(values.hour);
  const minute = Number(values.minute);
  const second = Number(values.second);
  if (![year, month, day, hour, minute, second].every(Number.isFinite)) {
    throw new Error(`Unable to resolve timezone offset for ${timeZone}`);
  }

  const representedAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const inputWithoutMilliseconds = date.getTime() - date.getUTCMilliseconds();
  return representedAsUtc - inputWithoutMilliseconds;
};

export const localDateTimeToUtc = (
  dateKey: string,
  timeZone: string,
  hour = DEFAULT_WIDGET_GENERATION_HOUR,
  minute = DEFAULT_WIDGET_GENERATION_MINUTE
) => {
  const { year, month, day } = parseDateKey(dateKey);
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const initialOffset = getTimeZoneOffsetMs(timeZone, utcGuess);
  const initialCandidate = new Date(utcGuess.getTime() - initialOffset);
  const candidateOffset = getTimeZoneOffsetMs(timeZone, initialCandidate);
  return new Date(utcGuess.getTime() - candidateOffset);
};

export const formatWidgetDateKey = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error(`Unable to format widget date key for ${timeZone}`);
  }
  return `${year}-${month}-${day}`;
};

export const computeWidgetTryOnDueAt = ({
  dateKey,
  timezone,
  now = new Date(),
  hour = DEFAULT_WIDGET_GENERATION_HOUR,
  minute = DEFAULT_WIDGET_GENERATION_MINUTE,
}: ComputeWidgetTryOnDueAtOptions) => {
  const scheduled = localDateTimeToUtc(dateKey, timezone, hour, minute);
  const todayKey = formatWidgetDateKey(now, timezone);

  if (dateKey === todayKey && scheduled.getTime() <= now.getTime()) {
    return now;
  }

  return scheduled;
};
