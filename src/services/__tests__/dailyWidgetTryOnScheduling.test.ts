import {
  computeWidgetTryOnSchedule,
  computeWidgetTryOnDueAt,
  formatWidgetDateKey,
} from '../dailyWidgetTryOnScheduling';

describe('daily widget try-on scheduling', () => {
  it('generates tomorrow at 10:30 PM today and reveals it at midnight', () => {
    const now = new Date('2026-06-25T15:00:00.000Z');

    const schedule = computeWidgetTryOnSchedule({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(schedule.generationAt.toISOString()).toBe('2026-06-26T02:30:00.000Z');
    expect(schedule.revealAt.toISOString()).toBe('2026-06-26T04:00:00.000Z');
    expect(schedule.notificationAt.toISOString()).toBe('2026-06-26T11:00:00.000Z');
  });

  it('queues immediately when tomorrow is approved after 10:30 PM local time', () => {
    const now = new Date('2026-06-26T03:15:00.000Z');

    const dueAt = computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(dueAt).toBe(now);
  });

  it('queues a same-day approval immediately after midnight', () => {
    const now = new Date('2026-06-26T04:15:00.000Z');

    const dueAt = computeWidgetTryOnDueAt({
      dateKey: '2026-06-26',
      timezone: 'America/Toronto',
      now,
    });

    expect(dueAt).toBe(now);
  });

  it('keeps generation on the previous local calendar day across daylight saving changes', () => {
    const schedule = computeWidgetTryOnSchedule({
      dateKey: '2026-03-09',
      timezone: 'America/Toronto',
      now: new Date('2026-03-07T12:00:00.000Z'),
    });

    expect(schedule.generationAt.toISOString()).toBe('2026-03-09T02:30:00.000Z');
    expect(schedule.revealAt.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(schedule.notificationAt.toISOString()).toBe('2026-03-09T11:00:00.000Z');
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
    }).toISOString()).toBe('2026-06-26T02:30:00.000Z');

    dateTimeFormatSpy.mockRestore();
  });
});
