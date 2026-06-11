import fs from 'fs';
import path from 'path';

describe('VirtualChangingRoomScreen try-on processing overlay', () => {
  const getScreenSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'VirtualChangingRoomScreen.tsx'), 'utf8');

  it('does not render leading typing dots before the processing message', () => {
    const screenSource = getScreenSource();

    expect(screenSource).not.toContain('styles.tryOnTypingDotsRow');
    expect(screenSource).not.toContain('styles.tryOnTypingDot');
  });

  it('does not keep the foreground try-on modal polling for more than one minute', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain('const TRY_ON_RESULT_POLL_ATTEMPTS = 60');
    expect(screenSource).toContain(
      'virtualTryOnService.pollTryOnResult(result.tryonResultId, TRY_ON_RESULT_POLL_ATTEMPTS)'
    );
    expect(screenSource).not.toContain('pollTryOnResult(result.tryonResultId, 100)');
  });
});
