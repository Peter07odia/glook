import React, { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';

import { fetchBrands, Brand } from '../../lib/services/brandsService';
import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';

const FEATURED_BRANDS = [
  'The North Face',
  'Lululemon',
  'Balmain',
  'New Balance',
  'Gucci',
  'Aritzia',
  'Stüssy',
  'Nike',
  'Diesel',
  'Burberry',
  'Tory Burch',
  'Zara',
];

interface BrandSelectionProps {
  initialSelectedBrands?: string[];
  onBrandsSelect: (brands: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
}

export default function BrandSelection({
  initialSelectedBrands,
  onBrandsSelect,
  onBack,
  onSkip,
}: BrandSelectionProps) {
  const [selectedBrands, setSelectedBrands] = useState<string[]>(initialSelectedBrands ?? []);
  const [searchQuery, setSearchQuery] = useState('');
  const [allBrands, setAllBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(new Set());

  useEffect(() => {
    const loadBrands = async () => {
      try {
        setLoading(true);
        setError(null);

        const fetchedBrands = await fetchBrands();
        if (!fetchedBrands.length) {
          setError('No brands available right now.');
          return;
        }

        setAllBrands(fetchedBrands);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to load brands.';
        console.error('Error loading brands:', err);
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    void loadBrands();
  }, []);

  const featuredBrands = useMemo(() => {
    const featured = allBrands.filter((brand) => FEATURED_BRANDS.includes(brand['Brand Name'] ?? ''));
    return featured.length > 0 ? featured : allBrands.slice(0, 12);
  }, [allBrands]);

  const displayBrands = useMemo(() => {
    if (!searchQuery.trim()) {
      return featuredBrands;
    }

    const query = searchQuery.toLowerCase();
    return allBrands.filter((brand) => {
      const brandName = brand['Brand Name']?.toLowerCase() ?? '';
      const category = brand.category?.toLowerCase() ?? '';
      return brandName.includes(query) || category.includes(query);
    });
  }, [allBrands, featuredBrands, searchQuery]);

  const canContinue = selectedBrands.length > 0;

  const toggleBrand = (brandName: string) => {
    setSelectedBrands((current) =>
      current.includes(brandName)
        ? current.filter((name) => name !== brandName)
        : [...current, brandName]
    );
  };

  const footer = (
    <View style={styles.footerContent}>
      <Text style={styles.footerText}>
        {canContinue
          ? `${selectedBrands.length} brand${selectedBrands.length === 1 ? '' : 's'} selected`
          : 'Optional, but useful if you already know the labels you like.'}
      </Text>
      <TouchableOpacity
        style={[styles.primaryButton, !canContinue && styles.primaryButtonDisabled]}
        onPress={() => canContinue && onBrandsSelect(selectedBrands)}
        disabled={!canContinue}
        activeOpacity={0.85}
      >
        <Text
          style={[styles.primaryButtonText, !canContinue && styles.primaryButtonTextDisabled]}
        >
          Continue
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <OnboardingLayout
      step={4}
      title="Choose your brands."
      subtitle="Select the labels you already shop or search for most often."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
    >
      <View style={styles.searchWrapper}>
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search brands"
          placeholderTextColor="#9CA3AF"
        />
      </View>

      {loading ? <Text style={styles.stateText}>Loading brands...</Text> : null}
      {error ? <Text style={styles.stateText}>{error}</Text> : null}

      {!loading && !error ? (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>
            {searchQuery.trim() ? 'Results' : 'Featured brands'}
          </Text>

          {displayBrands.length > 0 ? (
            <View style={styles.grid}>
              {displayBrands.map((brand) => {
                const brandName = brand['Brand Name'] ?? 'Brand';
                const isSelected = selectedBrands.includes(brandName);
                const imageUrl = brand['Public URL'];

                return (
                  <TouchableOpacity
                    key={brand.id || brandName}
                    style={[styles.brandCard, isSelected && styles.brandCardSelected]}
                    onPress={() => toggleBrand(brandName)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.logoWrap}>
                      {imageUrl && !failedImageUrls.has(imageUrl) ? (
                        <Image
                          source={{ uri: imageUrl }}
                          style={styles.logo}
                          resizeMode="contain"
                          onError={() =>
                            setFailedImageUrls((current) => new Set([...current, imageUrl]))
                          }
                        />
                      ) : (
                        <Text style={styles.brandInitial}>{brandName.charAt(0).toUpperCase()}</Text>
                      )}
                    </View>
                    <Text style={[styles.brandName, isSelected && styles.brandNameSelected]} numberOfLines={2}>
                      {brandName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={styles.stateText}>No brands matched your search.</Text>
          )}
        </ScrollView>
      ) : null}
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  searchWrapper: {
    marginBottom: 16,
  },
  searchInput: {
    height: 48,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: onboardingTheme.text,
    fontSize: 15,
    backgroundColor: onboardingTheme.surface,
  },
  content: {
    paddingBottom: 12,
  },
  sectionLabel: {
    color: onboardingTheme.muted,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 14,
  },
  brandCard: {
    width: '48%',
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 16,
    padding: 14,
    backgroundColor: onboardingTheme.surface,
  },
  brandCardSelected: {
    borderColor: onboardingTheme.accent,
    backgroundColor: onboardingTheme.surfaceMuted,
  },
  logoWrap: {
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    backgroundColor: onboardingTheme.surfaceMuted,
    marginBottom: 12,
    overflow: 'hidden',
  },
  logo: {
    width: '72%',
    height: '72%',
  },
  brandInitial: {
    color: onboardingTheme.text,
    fontSize: 28,
    fontWeight: '600',
  },
  brandName: {
    color: onboardingTheme.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    minHeight: 40,
  },
  brandNameSelected: {
    color: onboardingTheme.accent,
  },
  stateText: {
    color: onboardingTheme.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  footerContent: {
    gap: 12,
  },
  footerText: {
    color: onboardingTheme.muted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: onboardingTheme.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonDisabled: {
    backgroundColor: onboardingTheme.border,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  primaryButtonTextDisabled: {
    color: onboardingTheme.muted,
  },
});
