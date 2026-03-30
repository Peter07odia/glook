export interface TutorialStep {
  id: string;
  tabIndex: number | null; // null = no spotlight (welcome step)
  title: string;
  body: string;
  iconName: 'sparkles' | 'shirt' | 'message-circle' | 'package' | 'user';
}

export const tutorialSteps: TutorialStep[] = [
  {
    id: 'welcome',
    tabIndex: null,
    title: 'Welcome to Glook',
    body: "Let's show you around. This'll only take a moment.",
    iconName: 'sparkles',
  },
  {
    id: 'tryon',
    tabIndex: 1, // TryOn is 2nd tab (0-indexed)
    title: 'Virtual Try-On',
    body: 'Upload your photo or pick a model, choose a pose and scene, and see any outfit on you.',
    iconName: 'shirt',
  },
  {
    id: 'chat',
    tabIndex: 0, // Chat is 1st tab
    title: 'Your AI Stylist',
    body: 'Ask Gem for outfit ideas, styling tips, or find items for any occasion.',
    iconName: 'message-circle',
  },
  {
    id: 'wardrobe',
    tabIndex: 2, // Wardrobe is 3rd tab
    title: 'Your Wardrobe',
    body: 'Snap a photo and AI categorizes it. Build your digital closet and plan outfits from it.',
    iconName: 'package',
  },
  {
    id: 'profile',
    tabIndex: 3, // Profile is 4th tab
    title: 'Your Profile',
    body: 'View try-on results, saved looks, and manage your account.',
    iconName: 'user',
  },
];
