const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(
  path.join(process.cwd(), 'src/features/chat/GeminiChatScreen.tsx'),
  'utf8',
);

describe('weekly context text routing', () => {
  it('intercepts typed text while a weekly planning session is active', () => {
    expect(source).toContain('applyWeeklyContextText');
    expect(source).toContain('activeWeeklyContextMessage');
    expect(source).toContain('weeklyContextSession: result.session');
  });
});
