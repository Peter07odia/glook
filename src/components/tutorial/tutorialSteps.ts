export interface TutorialStep {
  id: string;
  tabIndex: number | null; // null = no spotlight (welcome step)
  title: string;
  body: string;
  iconName: 'sparkles' | 'compass' | 'shirt' | 'message-circle' | 'package' | 'user';
}

// Tab order must match src/navigation/TabNavigator.tsx:
// 0 Discover · 1 Chat · 2 TryOn · 3 Wardrobe · 4 Profile
export const tutorialSteps: TutorialStep[] = [
  {
    id: 'welcome',
    tabIndex: null,
    title: 'Welcome to Glook',
    body: "Let's show you around. This'll only take a moment.",
    iconName: 'sparkles',
  },
  {
    id: 'discover',
    tabIndex: 0, // Discover is 1st tab
    title: 'Discover',
    body: 'Browse trending pieces and fresh looks picked for your style.',
    iconName: 'compass',
  },
  {
    id: 'chat',
    tabIndex: 1, // Chat is 2nd tab
    title: 'Your AI Stylist',
    body: 'Ask Gem for outfit ideas, styling tips, or find items for any occasion.',
    iconName: 'message-circle',
  },
  {
    id: 'tryon',
    tabIndex: 2, // TryOn is 3rd tab
    title: 'Virtual Try-On',
    body: 'Upload your photo or pick a model, choose a pose and scene, and see any outfit on you.',
    iconName: 'shirt',
  },
  {
    id: 'wardrobe',
    tabIndex: 3, // Wardrobe is 4th tab
    title: 'Your Wardrobe',
    body: 'Snap a photo and AI categorizes it. Build your digital closet and plan outfits from it.',
    iconName: 'package',
  },
  {
    id: 'profile',
    tabIndex: 4, // Profile is 5th tab
    title: 'Your Profile',
    body: 'View try-on results, saved looks, and manage your account.',
    iconName: 'user',
  },
];
