import { readFileSync } from 'fs';
import { join } from 'path';

describe('push-unregister-device source', () => {
  it('disables enabled push tokens for the authenticated user device', () => {
    const source = readFileSync(join(__dirname, 'index.ts'), 'utf8');

    expect(source).toContain("authClient.auth.getUser()");
    expect(source).toContain(".from('user_push_tokens')");
    expect(source).toContain(".update({ enabled: false, updated_at: now })");
    expect(source).toContain(".eq('user_id', user.id)");
    expect(source).toContain(".eq('device_id', deviceId)");
    expect(source).toContain(".eq('enabled', true)");
  });
});
