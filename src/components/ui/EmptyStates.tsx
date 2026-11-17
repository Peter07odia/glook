import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import {
  Search,
  Heart,
  Sparkles,
  RefreshCw,
  Clock,
} from 'lucide-react-native';
import type { SearchLandingChip } from '../screens/searchLandingChips';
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

const DEFAULT_LANDING_CHIPS: SearchLandingChip[] = [
  { label: 'Sneakers', query: 'Sneakers' },
  { label: 'Jackets', query: 'Jackets' },
  { label: 'Jeans', query: 'Jeans' },
  { label: 'Knitwear', query: 'Knitwear' },
  { label: 'Bags', query: 'Bags' },
  { label: 'Sunglasses', query: 'Sunglasses' },
];

/** Gentle staggered fade + rise for landing sections. */
function FadeInSection({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 360,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

function SearchEmptyState({
  onTrendingSearch,
  recentSearches = [],
  chips = DEFAULT_LANDING_CHIPS,
  onClearRecents,
}: {
  onTrendingSearch?: (query: string) => void;
  /** Already de-duplicated, most recent first. */
  recentSearches?: string[];
  chips?: SearchLandingChip[];
  onClearRecents?: () => void;
}) {
  return (
    <ScrollView
      style={styles.searchEmptyScroll}
      contentContainerStyle={styles.searchEmptyContainer}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {recentSearches.length > 0 && (
        <FadeInSection>
          <View style={styles.landingSection}>
            <View style={styles.landingSectionHeader}>
              <AppText style={styles.landingSectionTitle}>Recents</AppText>
              {onClearRecents && (
                <TouchableOpacity
                  onPress={onClearRecents}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear recent searches"
                >
                  <AppText style={styles.landingSectionAction}>Clear</AppText>
                </TouchableOpacity>
              )}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.recentPillRow}
              style={styles.recentPillScroll}
            >
              {recentSearches.map(query => (
                <TouchableOpacity
                  key={`recent-${query}`}
                  style={styles.recentPill}
                  onPress={() => onTrendingSearch?.(query)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Search for ${query}`}
                >
                  <Clock size={14} color={colors.text.secondary} />
                  <AppText style={styles.recentPillText} numberOfLines={1}>
                    {query}
                  </AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </FadeInSection>
      )}

      <FadeInSection delay={recentSearches.length ? 90 : 0}>
        <View style={styles.landingSection}>
          <View style={styles.landingSectionHeader}>
            <AppText style={styles.landingSectionTitle}>Explore</AppText>
          </View>
          <View style={styles.exploreChipWrap}>
            {chips.map(chip => (
              <TouchableOpacity
                key={`chip-${chip.query}`}
                style={styles.exploreChip}
                onPress={() => onTrendingSearch?.(chip.query)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Search for ${chip.label}`}
              >
                <View style={styles.exploreChipThumb}>
                  {chip.image ? (
                    <Image source={{ uri: chip.image }} style={styles.exploreChipImage} resizeMode="cover" />
                  ) : (
                    <Search size={14} color={colors.text.tertiary} />
                  )}
                </View>
                <AppText style={styles.exploreChipText}>{chip.label}</AppText>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </FadeInSection>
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
          Recents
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
    paddingTop: 20,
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
  description: {
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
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
  landingSection: {
    marginBottom: 28,
  },
  landingSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  landingSectionTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  landingSectionAction: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '600',
  },
  // Bleed the horizontal pill row to the screen edges while keeping the
  // first pill aligned with the section title.
  recentPillScroll: {
    marginHorizontal: -20,
  },
  recentPillRow: {
    gap: 8,
    paddingHorizontal: 20,
  },
  recentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 220,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: colors.background.off,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border.light,
  },
  recentPillText: {
    flexShrink: 1,
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '500',
  },
  exploreChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  exploreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingLeft: 5,
    paddingRight: 16,
    borderRadius: 23,
    backgroundColor: colors.background.main,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border.light,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  exploreChipThumb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.off,
  },
  exploreChipImage: {
    width: '100%',
    height: '100%',
  },
  exploreChipText: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '600',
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
