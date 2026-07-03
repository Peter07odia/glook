const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

describe('widget overnight schedule integration', () => {
  it('stores reveal and notification timing and handles post-generation core edits', () => {
    const migrationName = fs.readdirSync(path.join(root, 'supabase/migrations'))
      .find(name => name.endsWith('_widget_overnight_schedule.sql'));
    expect(migrationName).toBeTruthy();
    const migration = fs.readFileSync(
      path.join(root, 'supabase/migrations', migrationName),
      'utf8',
    );

    expect(migration).toContain('reveal_at timestamptz');
    expect(migration).toContain('notification_due_at timestamptz');
    expect(migration).toContain('notification_sent_at timestamptz');
    expect(migration).toContain('tryon_input_fingerprint text');
    expect(migration).toContain('tryon_regeneration_requested_at timestamptz');
    expect(migration).toContain('OUTFIT_CHANGED_AFTER_GENERATION');
    expect(migration).toContain("time '22:30'");
    expect(migration).toContain('before insert or update on public.planned_outfits');
  });

  it('offers an explicit update action instead of charging again automatically', () => {
    const planner = fs.readFileSync(
      path.join(root, 'src/features/planner/PlannerSheet.tsx'),
      'utf8',
    );

    expect(planner).toContain('Update try-on');
    expect(planner).toContain('requestWidgetTryOnRegeneration');
    expect(planner).toContain('OUTFIT_CHANGED_AFTER_GENERATION');
  });

  it('defers ready pushes to the scheduler instead of sending on completion', () => {
    const tryOn = fs.readFileSync(
      path.join(root, 'supabase/functions/gemini-virtual-tryon/index.ts'),
      'utf8',
    );
    const readyBlock = tryOn.slice(
      tryOn.indexOf('async function markWidgetJobReady'),
      tryOn.indexOf('async function markWidgetJobFailure'),
    );
    const scheduler = fs.readFileSync(
      path.join(root, 'supabase/functions/widget-tryon-scheduler/index.ts'),
      'utf8',
    );

    expect(readyBlock).not.toContain('sendExpoPushToUser');
    expect(scheduler).toContain('sendDueReadyNotifications');
    expect(scheduler).toContain('notification_sent_at');
  });

  it('preloads tomorrow and installs a midnight WidgetKit timeline entry', () => {
    const widget = fs.readFileSync(
      path.join(root, 'ios/GlookDailyFitWidget/GlookDailyFitWidget.swift'),
      'utf8',
    );

    expect(widget).toContain('let tomorrowEntry = await loadEntry(for: tomorrow');
    expect(widget).toContain('entries: [todayEntry, tomorrowEntry]');
    expect(widget).toContain('nextMidnight');
  });
});
