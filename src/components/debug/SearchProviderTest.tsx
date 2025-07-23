import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../../constants/colors';
import { fashionSearch } from '../../services/basicFashionSearch';
import { SearchProviderType } from '../../services/searchProviders';

export default function SearchProviderTest() {
  const [query, setQuery] = useState('red dress');
  const [selectedProvider, setSelectedProvider] = useState<SearchProviderType>('brave');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const availableProviders = fashionSearch.getAvailableProviders();

  const handleSearch = async () => {
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    setResults(null);

    try {
      console.log(`🔍 Testing search with ${selectedProvider}: ${query}`);
      const searchResults = await fashionSearch.searchFashion(query, selectedProvider);
      setResults(searchResults);
      console.log('Search results:', searchResults);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Search failed';
      setError(errorMessage);
      console.error('Search error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleProviderChange = (provider: SearchProviderType) => {
    setSelectedProvider(provider);
    setResults(null);
    setError(null);
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Search Provider Test</Text>
      
      {/* Search Input */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Search Query</Text>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Enter search query..."
          placeholderTextColor={colors.textSecondary}
        />
      </View>

      {/* Provider Selection */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Search Provider</Text>
        <View style={styles.providerButtons}>
          {availableProviders.map((provider) => {
            const info = fashionSearch.getProviderInfo(provider);
            return (
              <TouchableOpacity
                key={provider}
                style={[
                  styles.providerButton,
                  selectedProvider === provider && styles.providerButtonSelected,
                ]}
                onPress={() => handleProviderChange(provider)}
              >
                <Text
                  style={[
                    styles.providerButtonText,
                    selectedProvider === provider && styles.providerButtonTextSelected,
                  ]}
                >
                  {info.name}
                </Text>
                <Text style={styles.providerDescription}>{info.description}</Text>
                <Text style={styles.providerFeatures}>
                  Features: {info.features.join(', ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Search Button */}
      <TouchableOpacity
        style={[styles.searchButton, loading && styles.searchButtonDisabled]}
        onPress={handleSearch}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.searchButtonText}>Search Fashion</Text>
        )}
      </TouchableOpacity>

      {/* Error Display */}
      {error && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Results Display */}
      {results && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Search Results</Text>
          
          <View style={styles.resultsInfo}>
            <Text style={styles.infoText}>Provider: {results.metadata?.provider}</Text>
            <Text style={styles.infoText}>Success: {results.success ? 'Yes' : 'No'}</Text>
            <Text style={styles.infoText}>Total Results: {results.total}</Text>
            <Text style={styles.infoText}>
              Search Time: {results.metadata?.searchTime || 'N/A'}ms
            </Text>
            {results.message && (
              <Text style={styles.infoText}>Message: {results.message}</Text>
            )}
          </View>

          {results.results.length > 0 && (
            <View>
              <Text style={styles.subTitle}>Sample Results</Text>
              {results.results.slice(0, 3).map((item: any, index: number) => (
                <View key={item.id} style={styles.resultItem}>
                  <Text style={styles.resultTitle}>{item.title}</Text>
                  <Text style={styles.resultDetail}>Brand: {item.brand || 'N/A'}</Text>
                  <Text style={styles.resultDetail}>Price: {item.price || 'N/A'}</Text>
                  <Text style={styles.resultDetail}>Source: {item.source}</Text>
                  <Text style={styles.resultDetail}>
                    Relevance: {item.relevanceScore?.toFixed(2) || 'N/A'}
                  </Text>
                  {item.description && (
                    <Text style={styles.resultDescription} numberOfLines={2}>
                      {item.description}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 24,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 12,
  },
  subTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: colors.text.primary,
    backgroundColor: colors.white,
  },
  providerButtons: {
    gap: 12,
  },
  providerButton: {
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  providerButtonSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  providerButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 4,
  },
  providerButtonTextSelected: {
    color: colors.primary,
  },
  providerDescription: {
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 4,
  },
  providerFeatures: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  searchButton: {
    backgroundColor: colors.primary,
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 24,
  },
  searchButtonDisabled: {
    opacity: 0.6,
  },
  searchButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  errorContainer: {
    backgroundColor: '#ffebee',
    padding: 12,
    borderRadius: 8,
    marginBottom: 24,
  },
  errorText: {
    color: '#c62828',
    fontSize: 14,
  },
  resultsInfo: {
    backgroundColor: colors.background.off,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 4,
  },
  resultItem: {
    backgroundColor: colors.white,
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  resultDetail: {
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 4,
  },
  resultDescription: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 8,
    fontStyle: 'italic',
  },
});