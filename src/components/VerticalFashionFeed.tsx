import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  RefreshControl,
  Text,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import FashionFeedItem from './FashionFeedItem';
import {
  FashionPost,
  getFashionPosts,
  getMoreFashionPosts,
  clearFeedCache,
} from '../services/fashionDataService';

const { height } = Dimensions.get('window');

export default function VerticalFashionFeed() {
  const [posts, setPosts] = useState<FashionPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [page, setPage] = useState(0); // Start at 0 for first pagination call
  const [hasMore, setHasMore] = useState(true);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    loadInitialPosts();
  }, []);

  const loadInitialPosts = async () => {
    try {
      setLoading(true);
      const initialPosts = await getFashionPosts(10); // Fetch 10 initial posts
      setPosts(initialPosts);
      setHasMore(initialPosts.length >= 10); // Assume more if we got full page
    } catch (error) {
      console.error('❌ Error loading posts:', error);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = async () => {
    try {
      setRefreshing(true);
      clearFeedCache(); // Clear cache to force fresh data
      setPage(0);
      setHasMore(true);
      const freshPosts = await getFashionPosts(10, undefined, false); // Force no cache
      setPosts(freshPosts);
      console.log('✅ Refreshed feed with', freshPosts.length, 'posts');
    } catch (error) {
      console.error('❌ Error refreshing posts:', error);
    } finally {
      setRefreshing(false);
    }
  };

  const loadMorePosts = async () => {
    if (loadingMore || !hasMore) {
      console.log('⏭️ Skipping load more:', { loadingMore, hasMore });
      return;
    }

    try {
      setLoadingMore(true);
      const nextPage = page + 1;
      console.log(`📄 Loading page ${nextPage}...`);

      const morePosts = await getMoreFashionPosts(nextPage, 10);

      if (morePosts.length === 0) {
        console.log('🏁 No more posts available');
        setHasMore(false);
      } else {
        setPosts(prevPosts => [...prevPosts, ...morePosts]);
        setPage(nextPage);
        console.log(`✅ Loaded ${morePosts.length} more posts (total: ${posts.length + morePosts.length})`);

        // If we got fewer posts than requested, we're likely at the end
        if (morePosts.length < 10) {
          setHasMore(false);
        }
      }
    } catch (error) {
      console.error('❌ Error loading more posts:', error);
    } finally {
      setLoadingMore(false);
    }
  };

  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0) {
      setCurrentIndex(viewableItems[0].index || 0);
    }
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  const renderItem = ({ item, index }: { item: FashionPost; index: number }) => (
    <FashionFeedItem
      post={item}
      isActive={index === currentIndex}
    />
  );

  const renderFooter = () => {
    if (loadingMore) {
      return (
        <View style={styles.loadingFooter}>
          <ActivityIndicator size="large" color="#111827" />
          <Text style={styles.loadingText}>Loading more fashion...</Text>
        </View>
      );
    }

    if (!hasMore && posts.length > 0) {
      return (
        <View style={styles.loadingFooter}>
          <Text style={styles.endText}>You've reached the end! 🎉</Text>
          <Text style={styles.endSubtext}>Pull down to refresh for new items</Text>
        </View>
      );
    }

    return null;
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#111827" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="black" translucent />
      <FlatList
        ref={flatListRef}
        data={posts}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={height}
        snapToAlignment="start"
        decelerationRate="fast"
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onEndReached={loadMorePosts}
        onEndReachedThreshold={0.5}
        ListFooterComponent={renderFooter}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="white"
            colors={['#111827']}
          />
        }
        getItemLayout={(data, index) => ({
          length: height,
          offset: height * index,
          index,
        })}
        removeClippedSubviews={true}
        maxToRenderPerBatch={2}
        windowSize={3}
        initialNumToRender={1}
        style={styles.flatList}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'black',
  },
  flatList: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'black',
  },
  loadingFooter: {
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'black',
    paddingVertical: 20,
  },
  loadingText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 14,
    marginTop: 10,
    fontWeight: '500',
  },
  endText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 5,
  },
  endSubtext: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
  },
}); 