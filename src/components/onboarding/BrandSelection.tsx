import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import {
  GestureDetector,
  Gesture,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import {
  getBrandsCached,
  FEATURED_BRANDS,
  Brand,
} from '../../lib/services/brandsService';
import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';

// Soft per-brand circle tints (white background), cycled by index. Mirrors the
// design prototype's BRAND_TINTS.
const BRAND_TINTS = [
  '#E8623A', '#3B7A57', '#2F5FD0', '#7A4FC9', '#C9417A',
  '#D9943A', '#1FA08A', '#4B5563', '#B23B3B', '#2E8B57',
  '#5C6BC0', '#8D6E63', '#D4496A', '#E0922B', '#3FA796',
  '#6D4C9F', '#3C8DBC', '#C0703A', '#4A7A3A', '#A23C6B',
  '#487FD0', '#9B5DA8', '#C44E3C', '#3E8E7E', '#7A6A55',
];
const brandTint = (i: number) => BRAND_TINTS[i % BRAND_TINTS.length];

// Honeycomb / fisheye tuning. Ported from the design prototype's `HC` block.
const HC = {
  SPACING: 74, // distance between hex centers
  BASE: 62, // base circle diameter
  MIN_SCALE: 0.42,
  MAX_SCALE: 1.18,
  FALLOFF: 210, // px; larger = gentler shrink toward edges
};

// --- Hex geometry (ported verbatim from the prototype) -----------------------

type Axial = [number, number];

function hexRing(radius: number): Axial[] {
  if (radius === 0) return [[0, 0]];
  const dirs: Axial[] = [
    [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
  ];
  const res: Axial[] = [];
  let q = -radius;
  let r = radius; // start at corner (dirs[4] * radius)
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < radius; step++) {
      res.push([q, r]);
      q += dirs[side][0];
      r += dirs[side][1];
    }
  }
  return res;
}

interface HexPoint {
  x: number;
  y: number;
}

function honeycombPositions(n: number, spacing: number): HexPoint[] {
  const coords: Axial[] = [];
  let ring = 0;
  while (coords.length < n) {
    coords.push(...hexRing(ring));
    ring++;
  }
  return coords.slice(0, n).map(([q, r]) => ({
    x: spacing * (q + r / 2),
    y: spacing * 0.866 * r,
  }));
}

// Shared fisheye math, callable from Reanimated worklets. Given a disc's base
// position and the current pan offset, returns its scale + opacity based on the
// distance from the viewport's focal center.
function fisheye(x: number, y: number, ox: number, oy: number) {
  'worklet';
  const dist = Math.hypot(x + ox, y + oy);
  const scale = Math.max(
    HC.MIN_SCALE,
    Math.min(HC.MAX_SCALE, HC.MAX_SCALE - dist / HC.FALLOFF)
  );
  const opacity = Math.max(
    0.28,
    Math.min(1, 1.25 - dist / (HC.FALLOFF * 1.15))
  );
  return { scale, opacity };
}

interface ClusterBrand {
  name: string;
  imageUrl: string | null;
  tint: string;
  position: HexPoint;
}

interface BrandSelectionProps {
  initialSelectedBrands?: string[];
  onBrandsSelect: (brands: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
}

export default function BrandSelection({
  initialSelectedBrands,
  onBrandsSelect,
  onBack,
  onSkip,
  submitLabel = 'Continue',
}: BrandSelectionProps) {
  const [selectedBrands, setSelectedBrands] = useState<string[]>(
    initialSelectedBrands ?? []
  );
  // Chip strip visibility: starts expanded when arriving with saved picks
  // (the "what did I select before?" moment), collapsed during fresh runs.
  const [showSelected, setShowSelected] = useState<boolean>((initialSelectedBrands ?? []).length > 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [allBrands, setAllBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(
    new Set()
  );
  // Stage size — measured so the fisheye centers correctly on any device width.
  const [stage, setStage] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const loadBrands = async () => {
      try {
        setLoading(true);
        setError(null);

        const fetchedBrands = await getBrandsCached();
        if (!fetchedBrands.length) {
          setError('No brands available right now.');
          return;
        }

        setAllBrands(fetchedBrands);
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Failed to load brands.';
        console.error('Error loading brands:', err);
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    void loadBrands();
  }, []);

  // Stable brand ordering: featured allow-list first (so familiar labels pack
  // near the center), then everything else. Each brand keeps a fixed tint by its
  // ordered index so colors don't reshuffle when the list is filtered.
  const featuredOrder = useMemo(() => {
    if (!allBrands.length) {
      return [] as { brand: Brand; tint: string }[];
    }

    const byName = new Map<string, Brand>();
    allBrands.forEach((brand) => {
      const name = brand['Brand Name'];
      if (name) byName.set(name, brand);
    });

    const ordered: Brand[] = [];
    const seen = new Set<string>();

    FEATURED_BRANDS.forEach((name) => {
      const brand = byName.get(name);
      if (brand && !seen.has(name)) {
        ordered.push(brand);
        seen.add(name);
      }
    });

    allBrands.forEach((brand) => {
      const name = brand['Brand Name'] ?? '';
      if (!seen.has(name)) {
        ordered.push(brand);
        seen.add(name);
      }
    });

    return ordered.map((brand, i) => ({ brand, tint: brandTint(i) }));
  }, [allBrands]);

  // The cluster shown right now: the full featured set, or the search matches.
  // Positions are re-packed for whatever subset is visible so results recenter.
  const displayBrands = useMemo<ClusterBrand[]>(() => {
    if (!featuredOrder.length) return [];

    const query = searchQuery.trim().toLowerCase();
    const matched = query
      ? featuredOrder.filter(({ brand }) => {
          const name = brand['Brand Name']?.toLowerCase() ?? '';
          const category = brand.category?.toLowerCase() ?? '';
          return name.includes(query) || category.includes(query);
        })
      : featuredOrder;

    const positions = honeycombPositions(matched.length, HC.SPACING);

    return matched.map(({ brand, tint }, i) => ({
      name: brand['Brand Name'] ?? `Brand ${i + 1}`,
      imageUrl: brand['Public URL'],
      tint,
      position: positions[i],
    }));
  }, [featuredOrder, searchQuery]);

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
      {canContinue && showSelected ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {selectedBrands.map((name) => (
            <TouchableOpacity
              key={name}
              style={styles.chip}
              onPress={() => toggleBrand(name)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}`}
            >
              <Text style={styles.chipText} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.chipRemove}>×</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      {canContinue ? (
        <Text
          style={styles.footerText}
          onPress={() => setShowSelected((current) => !current)}
          suppressHighlighting
          accessibilityRole="button"
          accessibilityLabel={
            showSelected ? 'Hide selected brands' : 'Show selected brands'
          }
        >
          {`${selectedBrands.length} brand${
            selectedBrands.length === 1 ? '' : 's'
          } selected ${showSelected ? '▴' : '▾'}`}
        </Text>
      ) : (
        <Text style={styles.footerText}>
          Optional — drag around and tap any you love.
        </Text>
      )}
      {/* The whole button is the tap target (not just the label text), so a
          tap anywhere on it saves first time. */}
      <TouchableOpacity
        style={[
          styles.primaryButton,
          !canContinue && styles.primaryButtonDisabled,
        ]}
        onPress={() => onBrandsSelect(selectedBrands)}
        disabled={!canContinue}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={submitLabel}
        accessibilityState={{ disabled: !canContinue }}
        testID="brand-selection-submit"
      >
        <Text
          style={[
            styles.primaryButtonText,
            !canContinue && styles.primaryButtonTextDisabled,
          ]}
        >
          {submitLabel}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <OnboardingLayout
      step={4}
      title="Find your brands."
      subtitle="Drag to explore. Tap the ones you already love — they grow as they reach the center."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
      contentStyle={styles.layoutContent}
    >
      {loading ? <Text style={styles.stateText}>Loading brands...</Text> : null}
      {error ? <Text style={styles.stateText}>{error}</Text> : null}

      {!loading && !error ? (
        <>
          <View style={styles.searchWrapper}>
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search brands"
              placeholderTextColor={onboardingTheme.muted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>

          <GestureHandlerRootView style={styles.stageRoot}>
            <View
              style={styles.stage}
              onLayout={(e: LayoutChangeEvent) => {
                const { width, height } = e.nativeEvent.layout;
                setStage({ width, height });
              }}
            >
              {stage.width > 0 && displayBrands.length > 0 ? (
                <HoneycombCluster
                  // Re-mount the cluster when the visible set changes so its pan
                  // offset resets and matches appear centered.
                  key={`${searchQuery.trim()}:${displayBrands.length}`}
                  brands={displayBrands}
                  stageWidth={stage.width}
                  stageHeight={stage.height}
                  selectedBrands={selectedBrands}
                  failedImageUrls={failedImageUrls}
                  onToggle={toggleBrand}
                  onImageError={(url) =>
                    setFailedImageUrls((current) => new Set([...current, url]))
                  }
                />
              ) : stage.width > 0 && searchQuery.trim() ? (
                <Text style={[styles.stateText, styles.emptyState]}>
                  No brands matched “{searchQuery.trim()}”.
                </Text>
              ) : null}
            </View>
          </GestureHandlerRootView>
        </>
      ) : null}
    </OnboardingLayout>
  );
}

// --- Honeycomb cluster --------------------------------------------------------

interface HoneycombClusterProps {
  brands: ClusterBrand[];
  stageWidth: number;
  stageHeight: number;
  selectedBrands: string[];
  failedImageUrls: Set<string>;
  onToggle: (name: string) => void;
  onImageError: (url: string) => void;
}

function HoneycombCluster({
  brands,
  stageWidth,
  stageHeight,
  selectedBrands,
  failedImageUrls,
  onToggle,
  onImageError,
}: HoneycombClusterProps) {
  // Pan offset (design px) shared with the UI thread for the fisheye worklets.
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // Cluster bounds for pan clamping (same padding as the prototype).
  const bounds = useMemo(() => {
    const xs = brands.map((b) => b.position.x);
    const ys = brands.map((b) => b.position.y);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  }, [brands]);

  const pan = Gesture.Pan()
    .onBegin(() => {
      startX.value = offsetX.value;
      startY.value = offsetY.value;
    })
    .onUpdate((e) => {
      'worklet';
      const pad = 70;
      const nextX = startX.value + e.translationX;
      const nextY = startY.value + e.translationY;
      offsetX.value = Math.max(
        -bounds.maxX - pad,
        Math.min(-bounds.minX + pad, nextX)
      );
      offsetY.value = Math.max(
        -bounds.maxY - pad,
        Math.min(-bounds.minY + pad, nextY)
      );
    });

  return (
    <GestureDetector gesture={pan}>
      <View style={StyleSheet.absoluteFill}>
        {/* faint focus glow at center */}
        <View style={styles.focusGlow} pointerEvents="none" />
        {brands.map((brand) => (
          <HoneycombItem
            key={brand.name}
            brand={brand}
            stageWidth={stageWidth}
            stageHeight={stageHeight}
            offsetX={offsetX}
            offsetY={offsetY}
            isSelected={selectedBrands.includes(brand.name)}
            imageFailed={
              !brand.imageUrl || failedImageUrls.has(brand.imageUrl)
            }
            onToggle={onToggle}
            onImageError={onImageError}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

interface HoneycombItemProps {
  brand: ClusterBrand;
  stageWidth: number;
  stageHeight: number;
  offsetX: ReturnType<typeof useSharedValue<number>>;
  offsetY: ReturnType<typeof useSharedValue<number>>;
  isSelected: boolean;
  imageFailed: boolean;
  onToggle: (name: string) => void;
  onImageError: (url: string) => void;
}

function HoneycombItem({
  brand,
  stageWidth,
  stageHeight,
  offsetX,
  offsetY,
  isSelected,
  imageFailed,
  onToggle,
  onImageError,
}: HoneycombItemProps) {
  const { x, y } = brand.position;

  // Fisheye transform: each disc reads the shared pan offset and recomputes its
  // own scale/opacity on the UI thread (mirrors the prototype's rAF loop).
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    const { scale, opacity } = fisheye(x, y, offsetX.value, offsetY.value);
    const left = stageWidth / 2 + x + offsetX.value - HC.BASE / 2;
    const top = stageHeight * 0.46 + y + offsetY.value - HC.BASE / 2;

    return {
      opacity,
      zIndex: Math.round(scale * 100),
      transform: [
        { translateX: left },
        { translateY: top },
        { scale },
      ] as const,
    };
  });

  // Label fades in only when the disc is large enough to read.
  const labelStyle = useAnimatedStyle(() => {
    'worklet';
    const { scale } = fisheye(x, y, offsetX.value, offsetY.value);
    const lo = Math.max(0, Math.min(1, (scale - 0.92) / 0.2));
    return { opacity: lo };
  });

  // Tap with built-in drag suppression — Gesture Handler only fires Tap when
  // the touch didn't travel far, so it won't mis-select while panning.
  const tap = Gesture.Tap()
    .maxDistance(6)
    .onEnd(() => {
      'worklet';
      runOnJS(onToggle)(brand.name);
    });

  const tint = brand.tint;
  const showImage = !imageFailed && brand.imageUrl;

  return (
    <Animated.View style={[styles.item, animatedStyle]}>
      <GestureDetector gesture={tap}>
        <View
          style={[
            styles.disc,
            {
              backgroundColor: isSelected ? tint : `${tint}1F`,
              borderColor: isSelected ? tint : `${tint}33`,
              borderWidth: isSelected ? 2.5 : 1,
            },
            isSelected && styles.discSelected,
          ]}
        >
          {showImage ? (
            <Image
              source={{ uri: brand.imageUrl as string }}
              style={styles.logo}
              contentFit="contain"
              cachePolicy="disk"
              onError={() => onImageError(brand.imageUrl as string)}
            />
          ) : (
            <Text
              style={[
                styles.wordmark,
                { color: isSelected ? '#FFFFFF' : tint },
              ]}
              numberOfLines={1}
            >
              {shortLabel(brand.name)}
            </Text>
          )}
          {isSelected ? (
            <View style={styles.check}>
              <Svg width={10} height={8} viewBox="0 0 14 10">
                <Path
                  d="M1 5l4 4 8-8"
                  stroke={tint}
                  strokeWidth={2.6}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>
          ) : null}
        </View>
      </GestureDetector>
      <Animated.Text
        style={[styles.label, labelStyle]}
        numberOfLines={1}
        pointerEvents="none"
      >
        {brand.name}
      </Animated.Text>
    </Animated.View>
  );
}

// Short wordmark fallback when a logo image is missing — first 4 chars.
function shortLabel(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 4) return trimmed.toUpperCase();
  return trimmed.slice(0, 4).toUpperCase();
}

const styles = StyleSheet.create({
  layoutContent: {
    marginHorizontal: -24, // bleed the stage to the full screen width
  },
  searchWrapper: {
    marginHorizontal: 24, // counter the layout bleed so the input stays inset
    marginBottom: 12,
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
  stageRoot: {
    flex: 1,
  },
  stage: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: onboardingTheme.surface,
  },
  focusGlow: {
    position: 'absolute',
    left: '50%',
    top: '46%',
    width: 220,
    height: 220,
    borderRadius: 999,
    marginLeft: -110,
    marginTop: -110,
    backgroundColor: 'rgba(17,24,39,0.04)',
  },
  item: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: HC.BASE,
    height: HC.BASE,
  },
  disc: {
    width: HC.BASE,
    height: HC.BASE,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  discSelected: {
    shadowColor: '#111827',
    shadowOpacity: 0.18,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  logo: {
    width: '70%',
    height: '70%',
  },
  wordmark: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  check: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  label: {
    position: 'absolute',
    top: HC.BASE + 2,
    left: -20,
    right: -20,
    textAlign: 'center',
    fontSize: 9.5,
    fontWeight: '600',
    color: onboardingTheme.text,
  },
  stateText: {
    color: onboardingTheme.muted,
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 24,
  },
  emptyState: {
    textAlign: 'center',
    marginTop: 48,
  },
  footerContent: {
    gap: 12,
  },
  chipRow: {
    gap: 8,
    paddingHorizontal: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    backgroundColor: onboardingTheme.surface,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    maxWidth: 160,
  },
  chipText: {
    color: onboardingTheme.text,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  chipRemove: {
    color: onboardingTheme.muted,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 16,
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
    textAlign: 'center',
  },
  primaryButtonTextDisabled: {
    color: onboardingTheme.muted,
  },
});
