import React from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import {
  Search,
  Camera,
  ChevronRight,
  Heart,
  Sparkles,
  RefreshCw,
} from 'lucide-react-native';
import { AppText, Heading } from './Typography';
import { Button } from './Button';
import { colors } from '../../constants/colors';

interface EmptyStateProps {
  type: 'no_results' | 'no_search' | 'search_error' | 'no_saved_items';
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  suggestions?: string[];
  onSuggestionPress?: (suggestion: string) => void;
}

function EmptyState({
  type,
  title,
  description,
  actionText,
  onAction,
  suggestions = [],
  onSuggestionPress,
}: EmptyStateProps) {
  const getIcon = () => {
    switch (type) {
      case 'no_results':
        return <Search size={48} color={colors.text.secondary} />;
      case 'search_error':
        return <RefreshCw size={48} color={colors.text.secondary} />;
      case 'no_saved_items':
        return <Heart size={48} color={colors.text.secondary} />;
      default:
        return <Sparkles size={48} color={colors.text.secondary} />;
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        {getIcon()}
      </View>
      
      <Heading level={4} style={styles.title}>
        {title}
      </Heading>
      
      <AppText variant="body" color="secondary" style={styles.description}>
        {description}
      </AppText>

      {actionText && onAction && (
        <Button
          title={actionText}
          variant="primary"
          size="md"
          onPress={onAction}
          style={styles.actionButton}
        />
      )}

      {suggestions.length > 0 && (
        <View style={styles.suggestionsContainer}>
          <AppText variant="body" style={styles.suggestionsTitle}>
            Try searching for:
          </AppText>
          <View style={styles.suggestionChips}>
            {suggestions.map((suggestion, index) => (
              <TouchableOpacity
                key={index}
                style={styles.suggestionChip}
                onPress={() => onSuggestionPress?.(suggestion)}
              >
                <AppText variant="small" style={styles.suggestionText}>
                  {suggestion}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

function SearchEmptyState({
  onTrendingSearch,
  onPhotoSearch,
}: {
  onTrendingSearch?: (query: string) => void;
  onPhotoSearch?: () => void;
}) {
  const discoverySearches = [
    {
      title: 'Summer dresses',
      query: 'Summer Dresses',
    },
    {
      title: 'Everyday sneakers',
      query: 'Sneakers',
    },
    {
      title: 'Vintage jackets',
      query: 'Vintage Jackets',
    },
    {
      title: 'Accessories',
      query: 'Accessories',
    },
  ];

  return (
    <ScrollView
      style={styles.searchEmptyScroll}
      contentContainerStyle={styles.searchEmptyContainer}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.searchIntro}>
        <Heading level={2} style={styles.welcomeTitle}>
          Find your next look
        </Heading>
        <AppText variant="body" color="secondary" style={styles.welcomeDescription}>
          Search by item, brand, color, or style.
        </AppText>
      </View>

      <TouchableOpacity
        style={styles.photoSearchRow}
        activeOpacity={0.72}
        onPress={onPhotoSearch}
        accessibilityRole="button"
        accessibilityLabel="Search by photo"
        accessibilityHint="Take a photo or choose one from your library to find similar fashion"
      >
        <View style={styles.photoSearchIcon}>
          <Camera size={21} color={colors.primary} />
        </View>
        <View style={styles.photoSearchCopy}>
          <AppText variant="body" style={styles.photoSearchTitle}>
            Search by photo
          </AppText>
          <AppText variant="small" color="secondary" style={styles.photoSearchDescription}>
            Take or upload a picture to find similar pieces
          </AppText>
        </View>
        <ChevronRight size={19} color={colors.text.tertiary} />
      </TouchableOpacity>

      <View style={styles.discoveryContainer}>
        <Heading level={5} style={styles.sectionTitle}>
          Explore
        </Heading>
        <View style={styles.discoveryList}>
          {discoverySearches.map((search, index) => (
            <TouchableOpacity
              key={search.query}
              style={[
                styles.discoveryRow,
                index < discoverySearches.length - 1 && styles.discoveryRowBorder,
              ]}
              onPress={() => onTrendingSearch?.(search.query)}
              activeOpacity={0.68}
              accessibilityRole="button"
              accessibilityLabel={`Search for ${search.title}`}
            >
              <AppText variant="body" style={styles.discoveryTitle}>
                {search.title}
              </AppText>
              <ChevronRight size={18} color={colors.text.tertiary} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

function SearchHistoryDropdown({
  top,
  recentSearches,
  onSearchSelect,
}: {
  top: number;
  recentSearches: string[];
  onSearchSelect?: (query: string) => void;
}) {
  return (
    <View style={[styles.searchHistoryDropdown, { top }]}>
      <View style={styles.searchHistoryDropdownHeader}>
        <AppText variant="small" style={styles.searchHistoryDropdownTitle}>
          Recent searches
        </AppText>
      </View>

      <View style={styles.searchHistoryList}>
        {recentSearches.slice(0, 5).map((search, index) => (
          <TouchableOpacity
            key={`recent-${index}`}
            style={styles.searchHistoryRow}
            onPress={() => onSearchSelect?.(search)}
            accessibilityRole="button"
            accessibilityLabel={`Search again for ${search}`}
          >
            <AppText variant="body" style={styles.searchHistoryQuery} numberOfLines={1}>
              {search}
            </AppText>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function NoResultsEmptyState({
  query,
  onRetry,
  onClearFilters,
  hasFilters = false,
}: {
  query: string;
  onRetry?: () => void;
  onClearFilters?: () => void;
  hasFilters?: boolean;
}) {
  const suggestions = [
    'Check your spelling',
    'Try more general terms',
    'Use different keywords',
    'Browse by category instead',
  ];

  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        <Search size={48} color={colors.text.secondary} />
      </View>
      
      <Heading level={4} style={styles.title}>
        No results for "{query}"
      </Heading>
      
      <AppText variant="body" color="secondary" style={styles.description}>
        We couldn't find any items matching your search. Try adjusting your search or filters.
      </AppText>

      <View style={styles.actionContainer}>
        {hasFilters && onClearFilters && (
          <Button
            title="Clear Filters"
            variant="secondary"
            size="md"
            onPress={onClearFilters}
            style={styles.secondaryButton}
          />
        )}
        
        {onRetry && (
          <Button
            title="Try Again"
            variant="primary"
            size="md"
            onPress={onRetry}
            style={styles.primaryButton}
          />
        )}
      </View>

      <View style={styles.suggestionsContainer}>
        <AppText variant="body" style={styles.suggestionsTitle}>
          Search Tips:
        </AppText>
        <View style={styles.tipsList}>
          {suggestions.map((tip, index) => (
            <View key={index} style={styles.tipItem}>
              <View style={styles.tipBullet} />
              <AppText variant="small" color="secondary" style={styles.tipText}>
                {tip}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 300,
  },
  searchEmptyContainer: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 48,
  },
  searchEmptyScroll: {
    flex: 1,
  },
  searchHistoryDropdown: {
    position: 'absolute',
    left: 64,
    right: 16,
    zIndex: 30,
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.main,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 12,
  },
  searchHistoryDropdownHeader: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
  },
  searchHistoryDropdownTitle: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  searchHistoryList: {
    paddingHorizontal: 8,
  },
  searchHistoryRow: {
    minHeight: 50,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchHistoryQuery: {
    flex: 1,
    color: colors.text.primary,
    fontWeight: '600',
  },
  searchIntro: {
    marginBottom: 24,
  },
  iconContainer: {
    marginBottom: 16,
    padding: 16,
    borderRadius: 50,
    backgroundColor: colors.background.off,
  },
  title: {
    textAlign: 'center',
    marginBottom: 8,
  },
  welcomeTitle: {
    marginBottom: 5,
    color: colors.text.primary,
    fontSize: 28,
    lineHeight: 34,
  },
  description: {
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  welcomeDescription: {
    maxWidth: 340,
    lineHeight: 22,
  },
  photoSearchRow: {
    minHeight: 76,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 32,
    backgroundColor: '#F5F5F7',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoSearchCopy: {
    flex: 1,
    paddingVertical: 12,
  },
  photoSearchTitle: {
    color: colors.text.primary,
    fontWeight: '600',
    lineHeight: 21,
  },
  photoSearchDescription: {
    lineHeight: 18,
    marginTop: 1,
  },
  photoSearchIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.background.main,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    marginBottom: 24,
    minWidth: 160,
  },
  actionContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  secondaryButton: {
    flex: 1,
  },
  primaryButton: {
    flex: 1,
  },
  searchOptions: {
    width: '100%',
    gap: 16,
    marginBottom: 32,
  },
  searchOption: {
    backgroundColor: colors.background.main,
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.background.off,
    alignItems: 'center',
  },
  searchOptionIcon: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 24,
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
  },
  searchOptionTitle: {
    marginBottom: 4,
    color: colors.text.primary,
  },
  searchOptionDescription: {
    textAlign: 'center',
    lineHeight: 18,
  },
  suggestionsContainer: {
    width: '100%',
    alignItems: 'center',
  },
  suggestionsTitle: {
    marginBottom: 12,
    color: colors.text.primary,
  },
  suggestionChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  suggestionText: {
    color: colors.text.secondary,
  },
  trendingContainer: {
    width: '100%',
    alignItems: 'center',
  },
  trendingChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  trendingChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.2)',
  },
  trendingChipText: {
    color: '#111827',
    fontWeight: '500',
  },
  sectionTitle: {
    color: colors.text.primary,
    marginBottom: 12,
  },
  discoveryContainer: {
    width: '100%',
  },
  discoveryList: {
    borderRadius: 16,
    paddingHorizontal: 16,
    backgroundColor: '#F5F5F7',
  },
  discoveryRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  discoveryRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#D7D7DB',
  },
  discoveryTitle: {
    flex: 1,
    color: colors.text.primary,
    fontWeight: '500',
  },
  tipsList: {
    gap: 8,
    alignItems: 'flex-start',
  },
  tipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tipBullet: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.text.secondary,
  },
  tipText: {
    flex: 1,
  },
});

export {
  EmptyState,
  SearchEmptyState,
  SearchHistoryDropdown,
  NoResultsEmptyState,
};
