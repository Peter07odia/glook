import { readFileSync } from 'fs';
import { join } from 'path';

describe('AuthContext push notification sync wiring', () => {
  const source = readFileSync(join(__dirname, '../AuthContext.tsx'), 'utf8');

  it('syncs app push registration for authenticated users before widget sync', () => {
    expect(source).toContain("import { pushNotificationService } from '../services/pushNotificationService';");
    expect(source).toContain('pushNotificationService.syncForAuthenticatedUser(user.id)');
    expect(source.indexOf('pushNotificationService.syncForAuthenticatedUser(user.id)'))
      .toBeLessThan(source.indexOf('widgetAutomationService.syncForAuthenticatedUser(user.id)'));
  });

  it('disables push registration before signing out', () => {
    expect(source).toContain('pushNotificationService.disableForCurrentUser()');
    expect(source.indexOf('pushNotificationService.disableForCurrentUser()'))
      .toBeLessThan(source.indexOf('supabase.auth.signOut()'));
  });
});
