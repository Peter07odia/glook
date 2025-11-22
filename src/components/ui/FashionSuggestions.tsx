// Fashion Suggestions Component
// Scrollable pill-style buttons for fashion suggestions

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { colors } from '../../constants/colors';
import { FashionSuggestion } from '../../services/fashionSuggestionsService';

interface FashionSuggestionsProps {
  suggestions: FashionSuggestion[];
  onSuggestionPress: (suggestion: FashionSuggestion) => void;
  maxVisible?: number;
}

export default function FashionSuggestions({
  suggestions,
  onSuggestionPress,
  maxVisible = 5,
}: FashionSuggestionsProps) {
  if (!suggestions || suggestions.length === 0) {
    return null;
  }

  const visibleSuggestions = suggestions.slice(0, maxVisible);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        decelerationRate="fast"
        bounces={true}
        // Ensure proper scrolling behavior
        nestedScrollEnabled={true}
        pagingEnabled={false}
      >
        {visibleSuggestions.map((suggestion) => (
          <TouchableOpacity
            key={suggestion.id}
            style={styles.suggestionButton}
            onPress={() => onSuggestionPress(suggestion)}
            activeOpacity={0.7}
          >
            <Text style={styles.suggestionText}>{suggestion.text}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 12,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  suggestionButton: {
    backgroundColor: colors.primary,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20, // More rounded for pill effect
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
    height: 36, // Fixed height instead of minHeight
    flexShrink: 0, // Prevent shrinking
    // Add shadow for better visual separation
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3,
  },
  suggestionText: {
    color: 'white',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});