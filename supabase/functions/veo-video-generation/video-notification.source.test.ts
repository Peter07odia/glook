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
    // The push follows both saves, so tapping it opens a look whose variation
    // already has its video.
    expect(source.indexOf("from('virtual_tryon_variations')\n      .update({\n        video_url: publicUrl"))
      .toBeGreaterThan(source.indexOf('result_video_url: publicUrl'));
    expect(source.indexOf("from('virtual_tryon_variations')\n      .update({\n        video_url: publicUrl"))
      .toBeLessThan(source.indexOf('await sendExpoPushToUser'));
    expect(source.match(/await sendExpoPushToUser/g)).toHaveLength(1);
    expect(source.indexOf('result_video_url: publicUrl'))
      .toBeLessThan(source.indexOf("title: 'Your style video is ready'"));
  });
});
