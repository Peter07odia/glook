export interface FeatureTipDef {
  id: string;
  title: string;
  body: string;
  position: 'top' | 'bottom' | 'center';
  iconName?: string;
}

export const featureTips: Record<string, FeatureTipDef> = {
  tip_tryon_add_items: {
    id: 'tip_tryon_add_items',
    title: 'Add Items to Try On',
    body: 'Tap + to add clothing from your photos or search. You can try on multiple items together \u2014 mix tops, bottoms, and accessories in one look.',
    position: 'top',
    iconName: 'sparkles',
  },
  tip_tryon_scene: {
    id: 'tip_tryon_scene',
    title: 'Set Your Scene',
    body: 'Pick a background scene to visualize your outfit in context \u2014 studio, street, beach, and more.',
    position: 'bottom',
    iconName: 'sparkles',
  },
  tip_tryon_poses: {
    id: 'tip_tryon_poses',
    title: 'Strike a Pose',
    body: 'Choose a pose to see how your outfit looks from different angles and stances.',
    position: 'bottom',
    iconName: 'sparkles',
  },
  tip_tryon_color: {
    id: 'tip_tryon_color',
    title: 'Change Colors',
    body: 'Tap any color to recolor specific layers of your outfit. Try different shades before you buy.',
    position: 'bottom',
    iconName: 'palette',
  },
  tip_wardrobe_add: {
    id: 'tip_wardrobe_add',
    title: 'Build Your Closet',
    body: 'Tap + to snap a photo of any item. AI will remove the background, detect the category, and create a flat lay.',
    position: 'center',
    iconName: 'plus-circle',
  },
  tip_wardrobe_category: {
    id: 'tip_wardrobe_category',
    title: 'Auto-Categorized',
    body: 'Items are sorted by type automatically. Tap the 3-dot menu on any item to recategorize.',
    position: 'top',
    iconName: 'layers',
  },
  tip_chat_planner: {
    id: 'tip_chat_planner',
    title: 'Plan Your Outfits',
    body: 'Tap the calendar icon to open the Outfit Planner. Pick a date, assign items from your wardrobe to each slot.',
    position: 'top',
    iconName: 'calendar',
  },
  tip_chat_history: {
    id: 'tip_chat_history',
    title: 'Your Conversations',
    body: 'Swipe from the left to see past chats. Gem remembers your style preferences across sessions.',
    position: 'top',
    iconName: 'message-circle',
  },
  tip_profile_results: {
    id: 'tip_profile_results',
    title: 'Your Try-On Gallery',
    body: 'All your try-on results live here. Tap any to view, download, or share. Heart your favorites.',
    position: 'center',
    iconName: 'heart',
  },
  tip_search_trending: {
    id: 'tip_search_trending',
    title: 'Trending This Week',
    body: "Browse what's trending \u2014 updated weekly. Tap any item to try it on or save it to your wardrobe.",
    position: 'top',
    iconName: 'trending-up',
  },
};
