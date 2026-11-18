import {
  buildWidgetTryOnOffReminder,
  buildWidgetTryOnRequest,
  classifyTryOnStartFailure,
  getActionRequiredNotificationBody,
  hasValidInternalSecret,
  isEligibleWidgetAvatar,
  isReadyNotificationDue,
  selectWidgetTryOnSnapshotItems,
  validateWidgetOutfitItems,
  widgetAccessoryType,
} from './schedulerModel';

describe('widget try-on scheduler model', () => {
  it('requires the configured internal secret', () => {
    expect(hasValidInternalSecret('secret', 'secret')).toBe(true);
    expect(hasValidInternalSecret('wrong', 'secret')).toBe(false);
    expect(hasValidInternalSecret('', 'secret')).toBe(false);
    expect(hasValidInternalSecret('secret', '')).toBe(false);
  });

  it('accepts completed primary user-created avatars and rejects default models', () => {
    expect(isEligibleWidgetAvatar({
      avatar_type: 'ai_generated',
      avatar_url: 'https://example.com/avatar.png',
      is_default_model: false,
      is_primary: true,
      processing_status: 'completed',
    })).toBe(true);
    expect(isEligibleWidgetAvatar({
      avatar_type: 'custom',
      avatar_url: 'https://example.com/avatar.png',
      is_default_model: false,
      is_primary: true,
      processing_status: 'completed',
    })).toBe(true);
    expect(isEligibleWidgetAvatar({
      avatar_type: 'generic',
      avatar_url: 'https://example.com/default.png',
      is_default_model: true,
      is_primary: true,
      processing_status: 'completed',
    })).toBe(false);
  });

  it('marks missing item images as user action failures', () => {
    expect(validateWidgetOutfitItems({
      name: 'Today',
      items: [
        { id: 'item-1', name: 'Top', category: 'tops', source: 'wardrobe', wardrobeItemId: 'item-1', image: 'https://example.com/top.png' },
        { id: 'item-2', name: 'Trousers', category: 'bottoms', source: 'wardrobe', wardrobeItemId: 'item-2', image: 'https://example.com/trousers.png' },
        { id: 'item-3', name: 'Shoes', category: 'footwear', source: 'wardrobe', wardrobeItemId: 'item-3' },
      ],
      createdAt: 1,
    })).toEqual({
      valid: false,
      errorCode: 'MISSING_ITEM_IMAGE',
      errorMessage: 'Widget try-on needs a usable image for Shoes.',
    });
  });

  it('accepts a matching set and shoes as a complete try-on outfit', () => {
    const snapshot = {
      name: 'Green set',
      items: [
        { id: 'set-1', name: 'Green shirt and shorts set', category: 'outfit_set', source: 'wardrobe', image: 'https://example.com/set.png' },
        { id: 'shoe-1', name: 'Wallabee shoes', category: 'footwear', source: 'wardrobe', image: 'https://example.com/shoes.png' },
      ],
    };

    expect(validateWidgetOutfitItems(snapshot)).toEqual({ valid: true });

    const request = buildWidgetTryOnRequest({
      userId: 'user-1',
      jobId: 'job-1',
      plannedOutfitId: 'planned-1',
      outfitVersion: 1,
      date: '2026-08-01',
      avatar: { id: 'avatar-1', avatar_url: 'https://example.com/avatar.png' },
      outfitSnapshot: snapshot,
    });

    expect(request.clothingItems.map(item => item.category)).toEqual(['outfit_set', 'shoes']);
  });

  it('builds the internal Gemini try-on request with widget metadata', () => {
    const request = buildWidgetTryOnRequest({
      userId: 'user-1',
      jobId: 'job-1',
      plannedOutfitId: 'planned-1',
      outfitVersion: 2,
      date: '2026-06-26',
      avatar: {
        id: 'avatar-1',
        avatar_url: 'https://example.com/avatar.png',
      },
      outfitSnapshot: {
        name: 'Friday',
        createdAt: 1,
        items: [
          { id: 'top-1', name: 'Top', category: 'tops', source: 'wardrobe', wardrobeItemId: 'top-1', image: 'https://example.com/top.png' },
          { id: 'bottom-1', name: 'Trouser', category: 'bottoms', source: 'wardrobe', wardrobeItemId: 'bottom-1', image: 'https://example.com/bottom.png' },
          { id: 'shoe-1', name: 'Shoe', category: 'footwear', source: 'suggestion', acceptedSuggestion: true, image: 'https://example.com/shoe.png' },
          { id: 'bag-1', name: 'Bag', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'bag-1', image: 'https://example.com/bag.png' },
        ],
      },
    });

    expect(request).toMatchObject({
      operation: 'virtual_tryon',
      userId: 'user-1',
      avatarId: 'avatar-1',
      avatarUrl: 'https://example.com/avatar.png',
      workflowMode: 'one_shot_outfit',
      requestMetadata: {
        source: 'daily_widget',
        widgetJobId: 'job-1',
        plannedOutfitId: 'planned-1',
        outfitVersion: 2,
        date: '2026-06-26',
      },
      clothingItems: [
        {
          imageUrl: 'https://example.com/top.png',
          category: 'top',
          name: 'Top',
          inputSource: 'original',
        },
        {
          imageUrl: 'https://example.com/bottom.png',
          category: 'bottom',
          name: 'Trouser',
          inputSource: 'original',
        },
        {
          imageUrl: 'https://example.com/shoe.png',
          category: 'shoes',
          name: 'Shoe',
          inputSource: 'original',
        },
        {
          imageUrl: 'https://example.com/bag.png',
          category: 'bag',
          accessoryType: 'bag',
          name: 'Bag',
          inputSource: 'original',
        },
      ],
    });
  });

  it('adds planned accessories after the clothing, typed for placement and capped at three', () => {
    const core = [
      { id: 'top', name: 'Tee', category: 'tops', source: 'wardrobe', wardrobeItemId: 'top', image: 'top.png' },
      { id: 'bottom', name: 'Flare jeans', category: 'bottoms', source: 'wardrobe', wardrobeItemId: 'bottom', image: 'bottom.png' },
      { id: 'shoe', name: 'Raffia sandal', category: 'footwear', source: 'wardrobe', wardrobeItemId: 'shoe', image: 'shoe.png' },
    ];
    const items = selectWidgetTryOnSnapshotItems({ items: [
      { id: 'bag', name: 'Maria Faux Suede Shoulder Bag', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'bag', image: 'bag.png' },
      ...core,
      { id: 'noimg', name: 'Gold hoops', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'noimg' },
      { id: 'neck', name: 'Layered chain', category: 'jewelry', source: 'wardrobe', wardrobeItemId: 'neck', image: 'neck.png' },
      { id: 'sun', name: 'Cat-eye sunglasses', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'sun', image: 'sun.png' },
      { id: 'watch', name: 'Steel watch', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'watch', image: 'watch.png' },
    ] });
    expect(items.map(item => item.id)).toEqual(['top', 'bottom', 'shoe', 'bag', 'neck', 'sun']);
    expect(items.slice(3).map(widgetAccessoryType)).toEqual(['bag', 'necklace', 'glasses']);
  });

  it('does not block the try-on when an accessory has no usable image', () => {
    expect(validateWidgetOutfitItems({ items: [
      { id: 'top', name: 'Top', category: 'tops', source: 'wardrobe', wardrobeItemId: 'top', image: 'top.png' },
      { id: 'bottom', name: 'Jeans', category: 'bottoms', source: 'wardrobe', wardrobeItemId: 'bottom', image: 'bottom.png' },
      { id: 'shoe', name: 'Boot', category: 'footwear', source: 'wardrobe', wardrobeItemId: 'shoe', image: 'shoe.png' },
      { id: 'bag', name: 'Tote', category: 'accessories', source: 'wardrobe', wardrobeItemId: 'bag' },
    ] })).toEqual({ valid: true });
  });

  it('rejects an incomplete core outfit before starting try-on', () => {
    expect(validateWidgetOutfitItems({
      items: [
        { id: 'top', name: 'Top', category: 'tops', source: 'wardrobe', wardrobeItemId: 'top', image: 'top.png' },
      ],
    })).toMatchObject({
      valid: false,
      errorCode: 'INCOMPLETE_CORE_OUTFIT',
    });
  });

  it('uses failure-specific action-required notification copy', () => {
    expect(getActionRequiredNotificationBody('INCOMPLETE_CORE_OUTFIT')).toContain('matching set or dress');
    expect(getActionRequiredNotificationBody('INVALID_OUTFIT_SNAPSHOT')).toContain('save it again');
    expect(getActionRequiredNotificationBody('MISSING_PRIMARY_CUSTOM_AVATAR')).toContain('primary custom avatar');
    expect(getActionRequiredNotificationBody('TRYON_DAILY_RATE_LIMIT')).toContain('limit has been reached');
  });

  it('classifies credit failures as action-required and provider failures as retryable', () => {
    expect(classifyTryOnStartFailure({ status: 402, code: 'TRYON_LIMIT_EXCEEDED' }, 0)).toEqual({
      status: 'needs_action',
      errorCode: 'TRYON_LIMIT_EXCEEDED',
      retry: false,
    });

    expect(classifyTryOnStartFailure({ status: 503, code: 'GEMINI_HIGH_DEMAND' }, 0)).toEqual({
      status: 'scheduled',
      errorCode: 'GEMINI_HIGH_DEMAND',
      retry: true,
    });

    expect(classifyTryOnStartFailure({ status: 503, code: 'GEMINI_HIGH_DEMAND' }, 1)).toEqual({
      status: 'failed',
      errorCode: 'GEMINI_HIGH_DEMAND',
      retry: false,
    });
  });

  it('sends a ready notification only after its local-morning due time', () => {
    const job = {
      status: 'ready',
      notificationDueAt: '2026-06-26T11:00:00.000Z',
      notificationSentAt: null,
    };

    expect(isReadyNotificationDue(job, new Date('2026-06-26T10:59:59.000Z'))).toBe(false);
    expect(isReadyNotificationDue(job, new Date('2026-06-26T11:00:00.000Z'))).toBe(true);
    expect(isReadyNotificationDue(
      { ...job, notificationSentAt: '2026-06-26T11:00:01.000Z' },
      new Date('2026-06-26T11:05:00.000Z'),
    )).toBe(false);
  });

  it('words the off-switch reminder for tomorrow and for today, linking to the planner day', () => {
    expect(buildWidgetTryOnOffReminder({ date: '2026-11-19', isToday: false })).toEqual({
      title: "Thursday's Daily Fit is off",
      body: "Widget try-on is off for Thursday's planned look, so your widget won't show it. Tap to turn it on.",
      url: 'colorsoflife://planner?plannerDate=2026-11-19&from=widget',
    });
    expect(buildWidgetTryOnOffReminder({ date: '2026-11-18', isToday: true }).title).toBe("Today's Daily Fit is off");
  });
});
