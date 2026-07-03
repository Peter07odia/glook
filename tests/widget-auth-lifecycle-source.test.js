const fs = require('fs');
const path = require('path');

const authSource = fs.readFileSync(
  path.join(process.cwd(), 'src/contexts/AuthContext.tsx'),
  'utf8',
);
const registerDeviceSource = fs.readFileSync(
  path.join(process.cwd(), 'supabase/functions/widget-register-device/index.ts'),
  'utf8',
);
const widgetBridgeSource = fs.readFileSync(
  path.join(process.cwd(), 'ios/Glook/WidgetBridge.swift'),
  'utf8',
);

describe('widget account lifecycle contract', () => {
  it('synchronizes widget ownership whenever the authenticated user changes', () => {
    expect(authSource).toContain("import { widgetAutomationService } from '../services/widgetAutomationService'");
    expect(authSource).toContain('widgetAutomationService.syncForAuthenticatedUser(user.id)');
    expect(authSource).toContain('widgetAutomationService.clearForSignedOutUser()');
    expect(authSource).toContain('[loading, user?.id]');
  });

  it('revokes previous account credentials registered to the same device', () => {
    expect(registerDeviceSource).toContain(".from('widget_devices')");
    expect(registerDeviceSource).toContain(".eq('device_id', deviceId)");
    expect(registerDeviceSource).toContain(".neq('user_id', user.id)");
    expect(registerDeviceSource).toContain("revoked_at: now");
    expect(registerDeviceSource).toContain(".from('user_push_tokens')");
    expect(registerDeviceSource).toContain("enabled: false");
  });

  it('can recover account-bound widget configuration from App Group storage', () => {
    expect(widgetBridgeSource).toContain('func getWidgetConfiguration');
    expect(widgetBridgeSource).toContain('"isConfigured"');
    expect(widgetBridgeSource).toContain('"userId"');
  });
});
