import { supabase } from '../lib/supabase';
import { Database } from '../types/database.types';
import { useUserStore } from '../lib/store/userStore';
import { buildCatalogGenderTargets, buildPersonalizationProfile } from '../lib/personalization';

// Type for fashion items from database
type DatabaseFashionItem = Database['public']['Tables']['fashion_items']['Row'];
type DatabaseBrand = Database['public']['Tables']['brands']['Row'];
type DatabaseCategory = Database['public']['Tables']['categories']['Row'];

export interface FashionPost {
  id: string;
  imageUrl: string;
  videoUrl?: string;
  title: string;
  description: string;
  likes: number;
  comments: number;
  shares: number;
  user: {
    id: string;
    username: string;
    avatar: string;
    verified: boolean;
  };
  tags: string[];
  category: 'outfit' | 'style' | 'trend' | 'lookbook' | 'accessories';
  // Additional fields from database
  price?: number;
  originalPrice?: number;
  currency?: string;
  discountPercentage?: number;
  brand?: string;
  brandVerified?: boolean;
  itemId?: string; // Reference to fashion_items table
}

// Cache for feed data (5-minute TTL)
interface CacheEntry {
  data: FashionPost[];
  timestamp: number;
  page?: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const feedCache: Map<string, CacheEntry> = new Map();

const getDiscoveryPersonalization = () => buildPersonalizationProfile(useUserStore.getState().user);

const applyCatalogGenderTargetFilter = (query: any) => {
  const targets = buildCatalogGenderTargets(getDiscoveryPersonalization());
  return targets ? query.in('gender_target', targets) : query;
};

const buildFeedCacheKey = (limit: number, categoryId?: string) => {
  const profileSignature = getDiscoveryPersonalization().signature;
  return `feed_${limit}_${categoryId || 'all'}_${profileSignature}`;
};

// Demo user avatars for variety
const demoAvatars = [
  'https://images.unsplash.com/photo-1494790108755-2616b612b47c?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1489424731084-a5d8b219a5bb?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=100&h=100&fit=crop&crop=face',
  'https://images.unsplash.com/photo-1506277886164-e25aa3f4ef7f?w=100&h=100&fit=crop&crop=face',
];

/**
 * Generate realistic social engagement metrics based on item popularity
 */
const generateSocialMetrics = (popularityScore: number = 0.5) => {
  // Base metrics on popularity score (0-1 range)
  const baseMultiplier = Math.max(0.1, popularityScore);

  return {
    likes: Math.floor((5000 + Math.random() * 15000) * baseMultiplier),
    comments: Math.floor((100 + Math.random() * 400) * baseMultiplier),
    shares: Math.floor((30 + Math.random() * 150) * baseMultiplier),
  };
};

/**
 * Map category names to FashionPost category types
 */
const mapCategoryToPostCategory = (categoryName?: string): FashionPost['category'] => {
  if (!categoryName) return 'outfit';

  const name = categoryName.toLowerCase();
  if (name.includes('accessory') || name.includes('accessories')) return 'accessories';
  if (name.includes('style')) return 'style';
  if (name.includes('trend')) return 'trend';
  if (name.includes('lookbook') || name.includes('collection')) return 'lookbook';

  return 'outfit';
};

/**
 * Convert database FashionItem to FashionPost for feed display
 */
const fashionItemToPost = (
  item: DatabaseFashionItem,
  brand?: DatabaseBrand | null,
  category?: DatabaseCategory | null
): FashionPost | null => {
  try {
    // Parse images JSON
    const images = Array.isArray(item.images) ? item.images : [];
    if (images.length === 0) {
      console.warn(`Item ${item.id} has no images, skipping`);
      return null;
    }

    // Parse tags
    const tags = Array.isArray(item.tags) ? item.tags as string[] : [];

    // Generate social metrics based on popularity
    const metrics = generateSocialMetrics(item.popularity_score);

    // Create a pseudo-user from brand or use generic
    const brandName = brand?.name || 'Fashion Store';
    const userId = brand?.id || 'default';
    const isVerified = brand?.is_verified ?? false;
    const avatar = brand?.logo_url || demoAvatars[Math.floor(Math.random() * demoAvatars.length)];

    // Category mapping
    const categoryName = category?.name;
    const postCategory = mapCategoryToPostCategory(categoryName);

    // Create title and description
    const title = item.name;
    const description = item.description || `Check out this amazing ${categoryName || 'fashion item'}! ${tags.slice(0, 3).map(tag => `#${tag}`).join(' ')}`;

    return {
      id: item.id,
      itemId: item.id, // Store reference to original item
      imageUrl: String(images[0]), // Primary image
      videoUrl: item.video_url || undefined,
      title,
      description,
      likes: metrics.likes,
      comments: metrics.comments,
      shares: metrics.shares,
      user: {
        id: userId,
        username: brandName.toLowerCase().replace(/\s+/g, '_'),
        avatar,
        verified: isVerified,
      },
      tags,
      category: postCategory,
      price: item.price || undefined,
      originalPrice: item.original_price || undefined,
      currency: item.currency,
      discountPercentage: item.discount_percentage,
      brand: brandName,
      brandVerified: isVerified,
    };
  } catch (error) {
    console.error('Error converting item to post:', error);
    return null;
  }
};

// Fashion content data inspired by TikTok and fashion platforms (DEMO/FALLBACK DATA)
export const fashionPosts: FashionPost[] = [
  {
    id: '1',
    imageUrl: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400&h=600&fit=crop',
    title: 'Yellow Tracksuit Vibes ✨',
    description: 'Bringing that sporty chic energy to the streets! This yellow tracksuit is everything 💛 #SportyChic #StreetStyle',
    likes: 12500,
    comments: 234,
    shares: 89,
    user: {
      id: 'user1',
      username: 'stylequeendom',
      avatar: 'https://images.unsplash.com/photo-1494790108755-2616b612b47c?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#SportyChic', '#StreetStyle', '#YellowVibes', '#TrackSuit'],
    category: 'outfit'
  },
  {
    id: '2',
    imageUrl: 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=400&h=600&fit=crop',
    title: 'Sunglasses & Summer Vibes',
    description: 'Perfect summer look with these statement sunglasses 🕶️ Who else is ready for sunny days? #SummerStyle',
    likes: 8900,
    comments: 156,
    shares: 67,
    user: {
      id: 'user2',
      username: 'sunnydays_style',
      avatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop&crop=face',
      verified: false
    },
    tags: ['#SummerStyle', '#Sunglasses', '#OOTD', '#SunnyVibes'],
    category: 'accessories'
  },
  {
    id: '3',
    imageUrl: 'https://images.unsplash.com/photo-1485518882345-15568b007407?w=400&h=600&fit=crop',
    title: 'Mannequin Fashion Inspo',
    description: 'Store window displays are giving me major outfit inspiration! 🛍️ #WindowShopping #FashionInspo',
    likes: 15600,
    comments: 298,
    shares: 112,
    user: {
      id: 'user3',
      username: 'fashion_hunter',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#FashionInspo', '#WindowDisplay', '#Shopping', '#StyleHunt'],
    category: 'trend'
  },
  {
    id: '4',
    imageUrl: 'https://images.unsplash.com/photo-1574015974293-817f0ebebb74?w=400&h=600&fit=crop',
    title: 'Monochrome Magic ⚫⚪',
    description: 'Black and white never goes out of style! This minimalist look is perfection 🖤🤍',
    likes: 11200,
    comments: 187,
    shares: 94,
    user: {
      id: 'user4',
      username: 'minimal_maven',
      avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#Monochrome', '#MinimalStyle', '#BlackAndWhite', '#Timeless'],
    category: 'style'
  },
  {
    id: '5',
    imageUrl: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=400&h=600&fit=crop',
    title: 'Closet Organization Goals',
    description: 'When your closet looks this good, getting dressed is pure joy! 👗✨ #ClosetGoals #Organization',
    likes: 9800,
    comments: 145,
    shares: 78,
    user: {
      id: 'user5',
      username: 'organized_chic',
      avatar: 'https://images.unsplash.com/photo-1489424731084-a5d8b219a5bb?w=100&h=100&fit=crop&crop=face',
      verified: false
    },
    tags: ['#ClosetGoals', '#Organization', '#WardrobeInspo', '#StyleTips'],
    category: 'lookbook'
  },
  {
    id: '6',
    imageUrl: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?w=400&h=600&fit=crop',
    title: 'White Top Elegance',
    description: 'Sometimes simple is the most sophisticated choice 🤍 Classic white never fails!',
    likes: 13400,
    comments: 201,
    shares: 105,
    user: {
      id: 'user6',
      username: 'classic_elegance',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#ClassicStyle', '#WhiteTop', '#Elegance', '#Sophisticated'],
    category: 'style'
  },
  {
    id: '7',
    imageUrl: 'https://images.unsplash.com/photo-1492707892479-7bc8d5a4ee93?w=400&h=600&fit=crop',
    title: 'Accessories Flat Lay 📱',
    description: 'The perfect accessories combo: sunglasses, bag, watch & phone! What are your daily essentials?',
    likes: 7600,
    comments: 123,
    shares: 56,
    user: {
      id: 'user7',
      username: 'accessory_addict',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=face',
      verified: false
    },
    tags: ['#Accessories', '#FlatLay', '#Essentials', '#StyleDetails'],
    category: 'accessories'
  },
  {
    id: '8',
    imageUrl: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400&h=600&fit=crop',
    title: 'Shopping Spree Success! 🛍️',
    description: 'Best shopping day ever! These bags are full of amazing finds 💕 #ShoppingSpree #RetailTherapy',
    likes: 16800,
    comments: 312,
    shares: 134,
    user: {
      id: 'user8',
      username: 'shopping_queen',
      avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#Shopping', '#RetailTherapy', '#NewFinds', '#ShoppingHaul'],
    category: 'trend'
  },
  {
    id: '9',
    imageUrl: 'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?w=400&h=600&fit=crop',
    title: 'Minimalist Wardrobe',
    description: 'Less is more! Building a capsule wardrobe with quality pieces 🌿 #MinimalistFashion #Sustainable',
    likes: 10500,
    comments: 178,
    shares: 89,
    user: {
      id: 'user9',
      username: 'sustainable_style',
      avatar: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=100&h=100&fit=crop&crop=face',
      verified: true
    },
    tags: ['#MinimalistFashion', '#Sustainable', '#CapsuleWardrobe', '#QualityOverQuantity'],
    category: 'lookbook'
  },
  {
    id: '10',
    imageUrl: 'https://images.unsplash.com/photo-1571513800374-df1bbe650e56?w=400&h=600&fit=crop',
    title: 'Autumn Aesthetic 🍂',
    description: 'Dried flowers and cozy vibes - autumn fashion is here! Who else loves this season? #AutumnVibes',
    likes: 14200,
    comments: 245,
    shares: 118,
    user: {
      id: 'user10',
      username: 'autumn_aesthetic',
      avatar: 'https://images.unsplash.com/photo-1506277886164-e25aa3f4ef7f?w=100&h=100&fit=crop&crop=face',
      verified: false
    },
    tags: ['#AutumnVibes', '#CozyStyle', '#SeasonalFashion', '#Aesthetic'],
    category: 'trend'
  }
];

/**
 * Check if cached data is still valid
 */
const isCacheValid = (cacheEntry?: CacheEntry): boolean => {
  if (!cacheEntry) return false;
  const age = Date.now() - cacheEntry.timestamp;
  return age < CACHE_TTL_MS;
};

/**
 * Get fashion posts from database with caching
 * @param limit - Number of posts to fetch (default: 10)
 * @param categoryId - Optional category filter
 * @param useCache - Whether to use cached data (default: true)
 */
export const getFashionPosts = async (
  limit: number = 10,
  categoryId?: string,
  useCache: boolean = true
): Promise<FashionPost[]> => {
  try {
    // Check cache first
    const cacheKey = buildFeedCacheKey(limit, categoryId);
    const cached = feedCache.get(cacheKey);

    if (useCache && isCacheValid(cached)) {
      console.log('📦 Using cached fashion posts');
      return cached!.data;
    }

    console.log('🔍 Fetching fashion posts from database...');

    // Build query with brand and category joins
    let query = applyCatalogGenderTargetFilter(
      supabase
      .from('fashion_items')
      .select(`
        *,
        brands (*),
        categories (*)
      `)
      .eq('is_active', true)
      .order('popularity_score', { ascending: false })
      .limit(limit)
    );

    // Apply category filter if provided
    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query;

    if (error) {
      console.error('❌ Error fetching fashion posts:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.log('ℹ️ No fashion items in database, using demo posts');
      return fashionPosts;
    }

    // Convert database items to posts
    const posts: FashionPost[] = data
      .map((item: any) =>
        fashionItemToPost(item, item.brands, item.categories)
      )
      .filter((post): post is FashionPost => post !== null);

    console.log(`✅ Fetched ${posts.length} fashion posts from database`);

    // Cache the results
    feedCache.set(cacheKey, {
      data: posts,
      timestamp: Date.now(),
    });

    // If we got fewer items than expected, supplement with demo items
    if (posts.length < limit && posts.length < fashionPosts.length) {
      const supplementalPosts = fashionPosts.slice(0, limit - posts.length);
      return [...posts, ...supplementalPosts];
    }

    return posts;
  } catch (error) {
    console.error('❌ Failed to get fashion posts:', error);
    // Fallback to demo data on error
    console.log('ℹ️ Falling back to demo posts');
    return fashionPosts;
  }
};

/**
 * Get more fashion posts with pagination
 * @param page - Page number (0-indexed)
 * @param limit - Posts per page (default: 10)
 * @param categoryId - Optional category filter
 */
export const getMoreFashionPosts = async (
  page: number,
  limit: number = 10,
  categoryId?: string
): Promise<FashionPost[]> => {
  try {
    const offset = page * limit;

    console.log(`🔍 Fetching page ${page} (offset: ${offset}, limit: ${limit})`);

    // Build query with pagination
    let query = applyCatalogGenderTargetFilter(
      supabase
      .from('fashion_items')
      .select(`
        *,
        brands (*),
        categories (*)
      `)
      .eq('is_active', true)
      .order('popularity_score', { ascending: false })
      .range(offset, offset + limit - 1)
    );

    // Apply category filter if provided
    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query;

    if (error) {
      console.error('❌ Error fetching more posts:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.log('ℹ️ No more items in database');
      return []; // Return empty array when no more items
    }

    // Convert database items to posts
    const posts: FashionPost[] = data
      .map((item: any) =>
        fashionItemToPost(item, item.brands, item.categories)
      )
      .filter((post): post is FashionPost => post !== null);

    console.log(`✅ Fetched ${posts.length} more posts (page ${page})`);

    return posts;
  } catch (error) {
    console.error('❌ Failed to get more posts:', error);

    // Fallback: cycle through demo posts with modified IDs
    console.log('ℹ️ Falling back to demo posts for pagination');
    const morePosts = fashionPosts.map((post, index) => ({
      ...post,
      id: `${page}_${index + 1}`,
      likes: post.likes + Math.floor(Math.random() * 1000),
      comments: post.comments + Math.floor(Math.random() * 50),
      shares: post.shares + Math.floor(Math.random() * 20),
    }));

    return morePosts;
  }
};

/**
 * Get fashion posts filtered by category name
 * @param categoryName - Category name (e.g., 'tops', 'dresses', 'accessories')
 * @param limit - Number of posts to fetch
 */
export const getFashionPostsByCategory = async (
  categoryName: string,
  limit: number = 10
): Promise<FashionPost[]> => {
  try {
    console.log(`🔍 Fetching posts for category: ${categoryName}`);

    const { data, error } = await applyCatalogGenderTargetFilter(
      supabase
      .from('fashion_items')
      .select(`
        *,
        brands (*),
        categories!inner (*)
      `)
      .eq('is_active', true)
      .eq('categories.name', categoryName)
      .eq('categories.is_active', true)
      .order('popularity_score', { ascending: false })
      .limit(limit)
    );

    if (error) {
      console.error('❌ Error fetching posts by category:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.log(`ℹ️ No items found for category: ${categoryName}`);
      return [];
    }

    const posts: FashionPost[] = data
      .map((item: any) =>
        fashionItemToPost(item, item.brands, item.categories)
      )
      .filter((post): post is FashionPost => post !== null);

    console.log(`✅ Fetched ${posts.length} posts for category: ${categoryName}`);

    return posts;
  } catch (error) {
    console.error('❌ Failed to get posts by category:', error);
    return [];
  }
};

/**
 * Get fashion posts filtered by tags
 * @param tags - Array of tags to filter by
 * @param limit - Number of posts to fetch
 */
export const getFashionPostsByTags = async (
  tags: string[],
  limit: number = 10
): Promise<FashionPost[]> => {
  try {
    console.log(`🔍 Fetching posts with tags: ${tags.join(', ')}`);

    const { data, error } = await applyCatalogGenderTargetFilter(
      supabase
      .from('fashion_items')
      .select(`
        *,
        brands (*),
        categories (*)
      `)
      .eq('is_active', true)
      .contains('tags', tags)
      .order('popularity_score', { ascending: false })
      .limit(limit)
    );

    if (error) {
      console.error('❌ Error fetching posts by tags:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.log(`ℹ️ No items found with tags: ${tags.join(', ')}`);
      return [];
    }

    const posts: FashionPost[] = data
      .map((item: any) =>
        fashionItemToPost(item, item.brands, item.categories)
      )
      .filter((post): post is FashionPost => post !== null);

    console.log(`✅ Fetched ${posts.length} posts with matching tags`);

    return posts;
  } catch (error) {
    console.error('❌ Failed to get posts by tags:', error);
    return [];
  }
};

/**
 * Get personalized fashion posts based on user preferences
 * @param userPreferences - User style preferences, favorite colors, etc.
 * @param limit - Number of posts to fetch
 */
export const getPersonalizedFashionPosts = async (
  userPreferences: {
    stylePreferences?: string[];
    favoriteColors?: string[];
    preferredBrands?: string[];
    budgetMax?: number;
  },
  limit: number = 10
): Promise<FashionPost[]> => {
  try {
    console.log('🔍 Fetching personalized posts...');
    const personalization = getDiscoveryPersonalization();
    const effectivePreferences = {
      stylePreferences: userPreferences.stylePreferences?.length
        ? userPreferences.stylePreferences
        : personalization.preferredStyles,
      favoriteColors: userPreferences.favoriteColors?.length
        ? userPreferences.favoriteColors
        : personalization.favoriteColors,
      preferredBrands: userPreferences.preferredBrands?.length
        ? userPreferences.preferredBrands
        : personalization.preferredBrands,
      budgetMax: userPreferences.budgetMax,
    };

    // Start with base query
    let query = applyCatalogGenderTargetFilter(
      supabase
      .from('fashion_items')
      .select(`
        *,
        brands (*),
        categories (*)
      `)
      .eq('is_active', true)
      .order('popularity_score', { ascending: false })
    );

    // Apply budget filter if specified
    if (effectivePreferences.budgetMax) {
      query = query.lte('price', effectivePreferences.budgetMax);
    }

    query = query.limit(limit * 2); // Fetch more to filter by preferences

    const { data, error } = await query;

    if (error) {
      console.error('❌ Error fetching personalized posts:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.log('ℹ️ No items found for personalization');
      return await getFashionPosts(limit);
    }

    // Filter by colors and style preferences
    let filteredData = data;

    if (effectivePreferences.favoriteColors && effectivePreferences.favoriteColors.length > 0) {
      filteredData = filteredData.filter((item: any) => {
        const colors = Array.isArray(item.colors) ? item.colors : [];
        return effectivePreferences.favoriteColors!.some(favColor =>
          colors.some((color: string) =>
            color.toLowerCase().includes(favColor.toLowerCase())
          )
        );
      });
    }

    if (effectivePreferences.stylePreferences && effectivePreferences.stylePreferences.length > 0) {
      filteredData = filteredData.filter((item: any) => {
        const tags = Array.isArray(item.tags) ? item.tags : [];
        return effectivePreferences.stylePreferences!.some(style =>
          tags.some((tag: string) =>
            tag.toLowerCase().includes(style.toLowerCase())
          )
        );
      });
    }

    if (effectivePreferences.preferredBrands && effectivePreferences.preferredBrands.length > 0) {
      filteredData = filteredData.filter((item: any) => {
        const brandName = item.brands?.name || item.brand?.name || item.brand || '';
        return effectivePreferences.preferredBrands!.some(brand =>
          brandName.toLowerCase().includes(brand.toLowerCase())
        );
      });
    }

    // Convert to posts
    const posts: FashionPost[] = filteredData
      .slice(0, limit)
      .map((item: any) =>
        fashionItemToPost(item, item.brands, item.categories)
      )
      .filter((post): post is FashionPost => post !== null);

    console.log(`✅ Fetched ${posts.length} personalized posts`);

    // If not enough personalized results, supplement with popular items
    if (posts.length < limit) {
      const supplemental = await getFashionPosts(limit - posts.length);
      return [...posts, ...supplemental.filter(p => !posts.find(ep => ep.id === p.id))];
    }

    return posts;
  } catch (error) {
    console.error('❌ Failed to get personalized posts:', error);
    return await getFashionPosts(limit);
  }
};

/**
 * Clear the feed cache (use after pull-to-refresh)
 */
export const clearFeedCache = (): void => {
  feedCache.clear();
  console.log('🗑️ Feed cache cleared');
}; 
