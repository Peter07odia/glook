import fs from 'fs';
import path from 'path';

describe('VirtualChangingRoomScreen avatar selection', () => {
  const getScreenSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'VirtualChangingRoomScreen.tsx'), 'utf8');

  it('prefers the primary user avatar after loading avatars instead of staying on George', () => {
    const screenSource = getScreenSource();
    const loadUserAvatarsBody = screenSource.slice(
      screenSource.indexOf('const loadUserAvatars = async () => {'),
      screenSource.indexOf('  // Load all user avatars for the "View All" modal')
    );

    expect(loadUserAvatarsBody).toContain('const preferredUserAvatar = customAvatars.find(avatar => avatar.is_primary) || customAvatars[0];');
    expect(loadUserAvatarsBody).toContain(
      "setAvatarSettings({ selectedId: preferredUserAvatar.id, selectedType: 'user' });"
    );
  });

  it('persists the starred avatar as the primary avatar', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain('const handleSetDefaultAvatar = async (avatarId: string, avatarType:');
    expect(screenSource).toContain('await virtualTryOnService.setPrimaryAvatar(avatarId);');
    expect(screenSource).toContain('handleSetDefaultAvatar(item.id, type);');
  });

  it('does not initialize the try-on canvas to George before the saved default loads', () => {
    const screenSource = getScreenSource();
    const avatarSettingsState = screenSource.slice(
      screenSource.indexOf('const [avatarSettings, setAvatarSettings] = useState'),
      screenSource.indexOf('  const [defaultModelId, setDefaultModelId]')
    );

    expect(avatarSettingsState).toContain('selectedId: null');
    expect(avatarSettingsState).not.toContain("selectedId: 'default-george'");
    expect(screenSource).toContain("setAvatarSettings({ selectedId: DEFAULT_MODEL_FALLBACK_ID, selectedType: 'default' });");
    expect(screenSource).not.toContain("setAvatarSettings({ selectedId: 'default-george', selectedType: 'default' });");
  });

  it('caches the starred avatar selection for the next screen load', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain("const DEFAULT_AVATAR_SELECTION_KEY = 'tryOnDefaultAvatarSelection';");
    expect(screenSource).toContain('AsyncStorage.getItem(DEFAULT_AVATAR_SELECTION_KEY)');
    expect(screenSource).toContain('AsyncStorage.setItem(DEFAULT_AVATAR_SELECTION_KEY,');
    expect(screenSource).toContain('const cachedAvatarSource = cachedDefaultAvatar?.avatarUrl');
  });

  it('shows the first-visit avatar prompt once for users without custom avatars', () => {
    const screenSource = getScreenSource();

    expect(screenSource).toContain("const TRY_ON_AVATAR_PROMPT_SEEN_KEY = 'hasSeenTryOnAvatarPrompt';");
    expect(screenSource).toContain('AsyncStorage.getItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY)');
    expect(screenSource).toContain('userAvatars.length > 0');
    expect(screenSource).toContain('AsyncStorage.setItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY,');
  });

  it('labels avatars by display name instead of creation date in the all avatars modal', () => {
    const screenSource = getScreenSource();
    const allAvatarsGrid = screenSource.slice(
      screenSource.indexOf('{allUserAvatars.map((avatar) => {'),
      screenSource.indexOf('                    })}', screenSource.indexOf('{allUserAvatars.map((avatar) => {'))
    );

    expect(screenSource).toContain('const getAvatarDisplayName = (avatar: any, avatarType?: AvatarSelectionType): string =>');
    expect(allAvatarsGrid).toContain('{getAvatarDisplayName(avatar, avatarType)}');
    expect(allAvatarsGrid).not.toContain('toLocaleDateString');
  });

  it('resolves default avatars through the repairable default model service before try-on', () => {
    const screenSource = getScreenSource();
    const tryOnBody = screenSource.slice(
      screenSource.indexOf('const handleVirtualTryOn = async () => {'),
      screenSource.indexOf('      logTryOnTiming(\'avatar_resolved\'')
    );

    expect(tryOnBody).toContain('await defaultModelService.getDefaultModelById(userId, selectedAvatarId);');
    expect(tryOnBody).not.toContain('const defaultFromDB = allUserAvatars.find(avatar => avatar.id === selectedAvatarId);');
  });

  it('mirrors garment images to Supabase before sending them to try-on', () => {
    const screenSource = getScreenSource();
    const selectedItemsBlock = screenSource.slice(
      screenSource.indexOf('const selectedItems = await Promise.all'),
      screenSource.indexOf('      console.log(\'🎬 Draft outfit prepared for one-shot apply:\'')
    );

    expect(selectedItemsBlock).toContain('await searchItemToWardrobeService.ensureTryOnImageUrl(');
    expect(selectedItemsBlock).toContain('imageUrl: tryOnImageUrl');
    expect(selectedItemsBlock).not.toContain('imageUrl: resolvedImageUrl');
  });
});
