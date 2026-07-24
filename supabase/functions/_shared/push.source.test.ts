import { readFileSync } from 'fs';
import { join } from 'path';

describe('shared Expo push sender source', () => {
  const functionsRoot = join(__dirname, '..');
  const senderDeclaration = ['async function', 'sendExpoPushToUser'].join(' ');
  const expoPushEndpoint = ['https://exp.host', '/--/api/v2/push/send'].join('');

  it('keeps Expo push sending centralized in _shared/push.ts', () => {
    const sharedSource = readFileSync(join(__dirname, 'push.ts'), 'utf8');
    const schedulerSource = readFileSync(join(functionsRoot, 'widget-tryon-scheduler', 'index.ts'), 'utf8');
    const tryOnSource = readFileSync(join(functionsRoot, 'gemini-virtual-tryon', 'index.ts'), 'utf8');

    expect(sharedSource).toContain(senderDeclaration);
    expect(sharedSource).toContain(expoPushEndpoint);
    expect(sharedSource).toContain("type: message.preferenceKey || 'app_notification'");
    expect(sharedSource).toContain("sound: 'default'");

    expect(schedulerSource).toContain("import { sendExpoPushToUser } from '../_shared/push.ts';");
    expect(schedulerSource).toContain("preferenceKey: 'tryOnNeedsAction'");
    expect(schedulerSource).toContain("preferenceKey: 'dailyLookReady'");
    expect(schedulerSource).not.toContain(senderDeclaration);
    expect(schedulerSource).not.toContain(expoPushEndpoint);

    expect(tryOnSource).toContain("import { sendExpoPushToUser } from '../_shared/push.ts';");
    expect(tryOnSource).toContain("preferenceKey: 'tryOnNeedsAction'");
    expect(tryOnSource).not.toContain(senderDeclaration);
    expect(tryOnSource).not.toContain(expoPushEndpoint);
  });
});
