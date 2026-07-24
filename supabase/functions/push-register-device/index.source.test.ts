import { readFileSync } from 'fs';
import { join } from 'path';

describe('push-register-device source', () => {
  it('revokes previous owners by device id and Expo push token', () => {
    const source = readFileSync(join(__dirname, 'index.ts'), 'utf8');

    expect(source).toContain(".eq('device_id', deviceId)");
    expect(source).toContain(".eq('expo_push_token', expoPushToken)");
  });
});
