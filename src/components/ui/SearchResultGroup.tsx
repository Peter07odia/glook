import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  FlatList,
} from 'react-native';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { AppText, Heading } from './Typography';
import { VisualResultCard } from './VisualResultCard';
import { colors } from '../../constants/colors';

interface SearchResult {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  discount?: number;
  isVideo?: boolean;
  rating?: number;
  reviewCount?: number;
  url?: string;
  availability?: 'in_stock' | 'limited' | 'out_of_stock';
  trending?: boolean;
}

interface SearchResultGroupProps {
  title: string;
  items: SearchResult[];
  badge?: string;
  expanded?: boolean;
  onToggle?: () => void;
  onItemPress?: (item: SearchResult) => void;
  onItemSave?: (item: SearchResult) => void;
  onItemShare?: (item: SearchResult) => void;
  onItemTryOn?: (item: SearchResult) => void;
  savedItemIds?: Set<string>;
  showViewAll?: boolean;
  onViewAll?: () => void;
  maxItemsToShow?: number;
}

export default function SearchResultGroup({
  title,
  items,
  badge,
  expanded = true,
  onToggle,
  onItemPress,
  onItemSave,
  onItemShare,
  onItemTryOn,
  savedItemIds = new Set(),
  showViewAll = false,
  onViewAll,
  maxItemsToShow = 4,
}: SearchResultGroupProps) {
  const displayItems = expanded 
    ? (showViewAll ? items.slice(0, maxItemsToShow) : items)
    : [];

  const hasMoreItems = items.length > maxItemsToShow;

  const renderItem = ({ item }: { item: SearchResult }) => (
    <VisualResultCard
      key={item.id}
      id={item.id}
      title={item.title}
      brand={item.brand}
      price={item.price}
      originalPrice={item.originalPrice}
      image={item.image}
      source={item.source}
      discount={item.discount}
      isVideo={item.isVideo}
      rating={item.rating}
      reviewCount={item.reviewCount}
      url={item.url}
      availability={item.availability}
      trending={item.trending}
      isSaved={savedItemIds.has(item.id)}
      onPress={() => onItemPress?.(item)}
      onSave={() => onItemSave?.(item)}
      onShare={() => onItemShare?.(item)}
      onTryOn={() => onItemTryOn?.(item)}
    />
  );

  if (items.length === 0) return null;

  return (
    <View style={styles.container}>
      {/* Group Header */}
      <TouchableOpacity
        style={styles.header}
        onPress={onToggle}
        activeOpacity={0.7}
      >
        <View style={styles.headerLeft}>
          <Heading level={4} style={styles.title}>
            {title}
          </Heading>
          {badge && (
            <View style={styles.badge}>
              <AppText variant="tiny" style={styles.badgeText}>
                {badge}
              </AppText>
            </View>
          )}
        </View>
        
        <View style={styles.headerRight}>
          <AppText variant="small" color="secondary" style={styles.itemCount}>
            {items.length} items
          </AppText>
          {onToggle && (
            <View style={styles.chevron}>
              {expanded ? (
                <ChevronDown size={20} color={colors.text.secondary} />
              ) : (
                <ChevronRight size={20} color={colors.text.secondary} />
              )}
            </View>
          )}
        </View>
      </TouchableOpacity>

      {/* Group Content */}
      {expanded && (
        <View style={styles.content}>
          <FlatList
            data={displayItems}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            numColumns={2}
            contentContainerStyle={styles.grid}
            columnWrapperStyle={styles.row}
            showsVerticalScrollIndicator={false}
            scrollEnabled={false}
          />
          
          {/* View All Button */}
          {showViewAll && hasMoreItems && onViewAll && (
            <TouchableOpacity
              style={styles.viewAllButton}
              onPress={onViewAll}
              activeOpacity={0.7}
            >
              <AppText variant="body" style={styles.viewAllText}>
                View All {items.length} Items
              </AppText>
              <ChevronRight size={16} color="#7928CA" />
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

interface GroupedSearchResultsProps {
  results: SearchResult[];
  groupBy: 'brand' | 'price' | 'category' | 'none';
  onItemPress?: (item: SearchResult) => void;
  onItemSave?: (item: SearchResult) => void;
  onItemShare?: (item: SearchResult) => void;
  onItemTryOn?: (item: SearchResult) => void;
  savedItemIds?: Set<string>;
}

function GroupedSearchResults({
  results,
  groupBy,
  onItemPress,
  onItemSave,
  onItemShare,
  onItemTryOn,
  savedItemIds = new Set(),
}: GroupedSearchResultsProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(['all']));

  const toggleGroup = (groupKey: string) => {
    const newExpanded = new Set(expandedGroups);
    if (newExpanded.has(groupKey)) {
      newExpanded.delete(groupKey);
    } else {
      newExpanded.add(groupKey);
    }
    setExpandedGroups(newExpanded);
  };

  const groupResults = () => {
    if (groupBy === 'none') {
      return [{ key: 'all', title: 'All Results', items: results }];
    }

    const groups: { [key: string]: SearchResult[] } = {};

    results.forEach(item => {
      let groupKey = 'Other';
      
      switch (groupBy) {
        case 'brand':
          groupKey = item.brand || 'Unknown Brand';
          break;
        case 'price':
          const price = parseFloat(item.price?.replace('$', '') || '0');
          if (price === 0) groupKey = 'Price Not Available';
          else if (price < 50) groupKey = 'Under $50';
          else if (price < 100) groupKey = '$50 - $100';
          else if (price < 200) groupKey = '$100 - $200';
          else groupKey = 'Over $200';
          break;
        case 'category':
          // Simple category detection based on title
          const title = item.title.toLowerCase();
          if (title.includes('dress')) groupKey = 'Dresses';
          else if (title.includes('shirt') || title.includes('top') || title.includes('blouse')) groupKey = 'Tops';
          else if (title.includes('pants') || title.includes('jeans') || title.includes('trouser')) groupKey = 'Bottoms';
          else if (title.includes('shoe') || title.includes('boot') || title.includes('sneaker')) groupKey = 'Shoes';
          else if (title.includes('jacket') || title.includes('coat') || title.includes('blazer')) groupKey = 'Outerwear';
          else groupKey = 'Other';
          break;
      }

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(item);
    });

    // Sort groups by item count (descending)
    return Object.entries(groups)
      .map(([key, items]) => ({ key, title: key, items }))
      .sort((a, b) => b.items.length - a.items.length);
  };

  const groupedResults = groupResults();

  return (
    <View style={styles.groupedContainer}>
      {groupedResults.map(group => (
        <SearchResultGroup
          key={group.key}
          title={group.title}
          items={group.items}
          badge={group.items.length > 1 ? group.items.length.toString() : undefined}
          expanded={expandedGroups.has(group.key)}
          onToggle={() => toggleGroup(group.key)}
          onItemPress={onItemPress}
          onItemSave={onItemSave}
          onItemShare={onItemShare}
          onItemTryOn={onItemTryOn}
          savedItemIds={savedItemIds}
          showViewAll={group.items.length > 4}
          maxItemsToShow={4}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    overflow: 'hidden',
  },
  groupedContainer: {
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.background.off,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  title: {
    marginRight: 8,
  },
  badge: {
    backgroundColor: '#7928CA',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 20,
    alignItems: 'center',
  },
  badgeText: {
    color: colors.background.main,
    fontWeight: 'bold',
    fontSize: 10,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemCount: {
    fontSize: 12,
  },
  chevron: {
    padding: 4,
  },
  content: {
    padding: 16,
  },
  grid: {
    gap: 16,
  },
  row: {
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    marginTop: 16,
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.2)',
  },
  viewAllText: {
    color: '#7928CA',
    fontWeight: '500',
    marginRight: 4,
  },
});

export { SearchResultGroup, GroupedSearchResults };