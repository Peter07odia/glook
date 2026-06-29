import {
  computeWidgetTryOnDueAt,
  formatWidgetDateKey,
} from '../dailyWidgetTryOnScheduling';

describe('daily widget try-on scheduling', () => {
  it('schedules a future outfit for 6:00 AM in the user timezone', () => {
    const now = new Date('2026-06-25T15:00:00.000Z');

    const dueAt = computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(dueAt.toISOString()).toBe('2026-06-26T10:00:00.000Z');
  });

  it('queues today immediately when the local 6:00 AM time has already passed', () => {
    const now = new Date('2026-06-26T13:30:00.000Z');

    const dueAt = computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(dueAt).toBe(now);
  });

  it('keeps today scheduled for local 6:00 AM when approval happens before then', () => {
    const now = new Date('2026-06-26T08:30:00.000Z');

    const dueAt = computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(dueAt.toISOString()).toBe('2026-06-26T10:00:00.000Z');
  });

  it('formats local date keys in the requested timezone', () => {
    expect(formatWidgetDateKey(new Date('2026-06-26T03:30:00.000Z'), 'America/Toronto')).toBe('2026-06-25');
    expect(formatWidgetDateKey(new Date('2026-06-26T10:30:00.000Z'), 'America/Toronto')).toBe('2026-06-26');
  });

  it('does not depend on localized GMT offset names', () => {
    const RealDateTimeFormat = Intl.DateTimeFormat;
    const dateTimeFormatSpy = jest
      .spyOn(Intl, 'DateTimeFormat')
      .mockImplementation((locales, options) => {
        const formatter = new RealDateTimeFormat(locales, options);
        if (options?.timeZoneName !== 'shortOffset') return formatter;
        return {
          formatToParts: () => [{ type: 'timeZoneName', value: 'EDT' }],
        } as Intl.DateTimeFormat;
      });

    expect(computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now: new Date('2026-06-25T15:00:00.000Z'),
    }).toISOString()).toBe('2026-06-26T10:00:00.000Z');

    dateTimeFormatSpy.mockRestore();
  });
});
