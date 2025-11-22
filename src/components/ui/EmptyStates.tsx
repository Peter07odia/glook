import React from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import {
  Search,
  Image as ImageIcon,
  TrendingUp,
  Heart,
  ShoppingBag,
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
          <AppText variant="subtitle" style={styles.suggestionsTitle}>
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
}: {
  onTrendingSearch?: (query: string) => void;
}) {
  const trendingSearches = [
    'Summer Dresses',
    'Sneakers',
    'Vintage Jackets',
    'Formal Wear',
    'Casual Wear',
    'Accessories',
  ];

  return (
    <View style={styles.searchEmptyContainer}>
      <View style={styles.iconContainer}>
        <Sparkles size={64} color="#7928CA" />
      </View>
      
      <Heading level={3} style={styles.welcomeTitle}>
        Discover Your Style
      </Heading>
      
      <AppText variant="body" color="secondary" style={styles.welcomeDescription}>
        Search thousands of fashion items from top brands and discover your perfect look.
      </AppText>

      <View style={styles.searchOptions}>
        <TouchableOpacity style={styles.searchOption}>
          <View style={styles.searchOptionIcon}>
            <TrendingUp size={24} color="#7928CA" />
          </View>
          <AppText variant="body" style={styles.searchOptionTitle}>
            Trending Now
          </AppText>
          <AppText variant="small" color="secondary" style={styles.searchOptionDescription}>
            Discover what's popular this season
          </AppText>
        </TouchableOpacity>
      </View>

      <View style={styles.trendingContainer}>
        <AppText variant="body" style={styles.trendingTitle}>
          Popular Searches
        </AppText>
        <View style={styles.trendingChips}>
          {trendingSearches.map((search, index) => (
            <TouchableOpacity
              key={index}
              style={styles.trendingChip}
              onPress={() => onTrendingSearch?.(search)}
            >
              <AppText variant="small" style={styles.trendingChipText}>
                {search}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>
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
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 400,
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
    textAlign: 'center',
    marginBottom: 8,
    color: colors.text.primary,
  },
  description: {
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  welcomeDescription: {
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 20,
    paddingHorizontal: 16,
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
  trendingTitle: {
    marginBottom: 16,
    color: colors.text.primary,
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
    color: '#7928CA',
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
  NoResultsEmptyState,
};