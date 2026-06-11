import fs from 'fs';
import path from 'path';

describe('VirtualChangingRoomScreen avatar selection', () => {
  const getScreenSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'VirtualChangingRoomScreen.tsx'), 'utf8');

  it('prefers a completed user avatar after loading avatars instead of staying on George', () => {
    const screenSource = getScreenSource();
    const loadUserAvatarsBody = screenSource.slice(
      screenSource.indexOf('const loadUserAvatars = async () => {'),
      screenSource.indexOf('  // Load all user avatars for the "View All" modal')
    );

    expect(loadUserAvatarsBody).toContain('const preferredUserAvatar = customAvatars[0];');
    expect(loadUserAvatarsBody).toContain(
      "setAvatarSettings({ selectedId: preferredUserAvatar.id, selectedType: 'user' });"
    );
  });
});
