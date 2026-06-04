import fs from 'fs';
import path from 'path';

describe('VirtualChangingRoomScreen try-on processing overlay', () => {
  it('does not render leading typing dots before the processing message', () => {
    const screenSource = fs.readFileSync(
      path.join(__dirname, '..', 'VirtualChangingRoomScreen.tsx'),
      'utf8'
    );

    expect(screenSource).not.toContain('styles.tryOnTypingDotsRow');
    expect(screenSource).not.toContain('styles.tryOnTypingDot');
  });
});
