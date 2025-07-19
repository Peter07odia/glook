import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, StyleSheet, TextInput, TouchableOpacity, Image } from 'react-native';
import { smartSearchService } from '../../services/smartSearchService';
import { userStore } from '../../lib/store/userStore';
import { colors } from '../../constants/colors';

interface SearchResult {
  id: string;
  title: string;
  description?: string;
  brand?: string;
  price?: string;
  image?: string;
  source: 'web' | 'database';
  relevanceScore?: number;
}

export default function SmartSearchIntegrationExample() {
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Example: Search for trending items on component mount
  useEffect(() => {
    loadTrendingItems();
  }, []);

  const loadTrendingItems = async () => {
    setIsLoading(true);
    try {
      const user = userStore.getState().user;
      const response = await smartSearchService.searchFashion({
        query: 'trending fashion',
        userId: user?.id,
        limit: 10,
      });
      
      if (response.success) {
        setSearchResults(response.results);
      }
    } catch (error) {
      console.error('Failed to load trending items:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = async (query: string) => {
    if (!query.trim()) return;
    
    setIsLoading(true);
    try {
      const user = userStore.getState().user;
      const response = await smartSearchService.searchFashion({
        query,
        userId: user?.id,
        limit: 20,
      });
      
      if (response.success) {
        setSearchResults(response.results);
        console.log('Search completed:', {
          query: response.query.original,
          total: response.results.length,
          sources: response.metadata.sources,
        });
      }
    } catch (error) {
      console.error('Search failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleColorSearch = async (color: string) => {
    setIsLoading(true);
    try {
      const user = userStore.getState().user;
      const response = await smartSearchService.searchWithColors(
        `${color} fashion`,
        [color],
        user?.id
      );
      
      if (response.success) {
        setSearchResults(response.results);
      }
    } catch (error) {
      console.error('Color search failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const renderSearchResult = ({ item }: { item: SearchResult }) => (
    <TouchableOpacity style={styles.resultItem}>
      <View style={styles.resultImageContainer}>
        {item.image ? (
          <Image source={{ uri: item.image }} style={styles.resultImage} />
        ) : (
          <View style={styles.placeholderImage}>
            <Text style={styles.placeholderText}>No Image</Text>
          </View>
        )}
      </View>
      <View style={styles.resultContent}>
        <Text style={styles.resultTitle} numberOfLines={2}>
          {item.title}
        </Text>
        {item.brand && (
          <Text style={styles.resultBrand}>{item.brand}</Text>
        )}
        {item.price && (
          <Text style={styles.resultPrice}>{item.price}</Text>
        )}
        <Text style={styles.resultSource}>
          From: {item.source} | Score: {item.relevanceScore}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Smart Search Integration</Text>
        
        {/* Search Input */}
        <TextInput
          style={styles.searchInput}
          placeholder="Search fashion items..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={() => handleSearch(searchQuery)}
        />
        
        {/* Quick Color Filters */}
        <View style={styles.colorFilters}>
          <Text style={styles.filterLabel}>Quick Colors:</Text>
          {['red', 'blue', 'black', 'white'].map(color => (
            <TouchableOpacity
              key={color}
              style={[styles.colorButton, { backgroundColor: color }]}
              onPress={() => handleColorSearch(color)}
            />
          ))}
        </View>
      </View>

      {/* Results */}
      <FlatList
        data={searchResults}
        renderItem={renderSearchResult}
        keyExtractor={(item) => item.id}
        refreshing={isLoading}
        onRefresh={loadTrendingItems}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading...' : 'No results found'}
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    padding: 16,
    backgroundColor: colors.background.off,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
    color: colors.text.primary,
  },
  searchInput: {
    backgroundColor: colors.background.main,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    fontSize: 16,
    color: colors.text.primary,
  },
  colorFilters: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterLabel: {
    marginRight: 8,
    color: colors.text.secondary,
  },
  colorButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    marginHorizontal: 4,
    borderWidth: 1,
    borderColor: colors.text.secondary,
  },
  resultItem: {
    flexDirection: 'row',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  resultImageContainer: {
    width: 80,
    height: 80,
    marginRight: 12,
  },
  resultImage: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  placeholderImage: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    color: colors.text.secondary,
    fontSize: 12,
  },
  resultContent: {
    flex: 1,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 4,
  },
  resultBrand: {
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 4,
  },
  resultPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    marginBottom: 4,
  },
  resultSource: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.text.secondary,
    fontSize: 16,
  },
}); 