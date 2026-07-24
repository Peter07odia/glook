import { readFileSync } from 'fs';
import { join } from 'path';

describe('veo video completion notification source', () => {
  const source = readFileSync(join(__dirname, 'index.ts'), 'utf8');

  it('sends one video completion push after saving the public video URL', () => {
    expect(source).toContain("import { sendExpoPushToUser } from '../_shared/push.ts';");
    expect(source).toContain("title: 'Your style video is ready'");
    expect(source).toContain("preferenceKey: 'videoCompleted'");
    expect(source).toContain("source: 'video_generation'");
    expect(source).toContain('url: `colorsoflife://tryon-result/${tryOnResultId}`');
    expect(source).toContain('}, true);\n\n  await sendExpoPushToUser');
    expect(source.indexOf('result_video_url: publicUrl'))
      .toBeLessThan(source.indexOf("title: 'Your style video is ready'"));
  });
});
