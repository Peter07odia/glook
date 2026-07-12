# Onboarding Style Assets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 8 hardcoded onboarding styles with 15 new curated styles (optimized images, virtualized rendering, single shared catalog).

**Architecture:** A new `src/components/onboarding/styleCatalog.ts` module is the single source of truth for style `{id, label, description, maleImage, femaleImage}`. `VisualJourney.tsx` renders it via a virtualized `FlatList`; `SettingsModal.tsx` derives its chip list from the same module. Images are downscaled 700→400px and pngquant-compressed into `assets/styles/`.

**Tech Stack:** React Native 0.81 + Expo SDK 54, TypeScript, Jest (`jest-expo` preset — PNG `require()` is auto-stubbed), `sips` + `pngquant` for asset processing.

**Spec:** `docs/superpowers/specs/2026-07-11-onboarding-style-assets-design.md`

## Global Constraints

- Branch: `feat/onboarding-style-assets`. The worktree contains unrelated dirty files (android/widget/tryon) — NEVER `git add -A` or `git add .`; stage only the exact paths named in each commit step.
- Stored style tokens are space-separated lowercase (`smart casual`, `quiet luxury`) — never hyphenated. Filenames stay hyphenated (`smart-casual-male.png`).
- Catalog order (most common first): casual, smart casual, streetwear, minimalist, classic, athleisure, professional, preppy, vintage, bohemian, edgy, romantic, glamorous, quiet luxury, eclectic.
- Do not modify `OnboardingFlow.tsx`, `profileService.ts`, `personalization.ts`, `discoverFeedService.ts`, or any native/config file.
- Originals in `assets/glook-style-assets/` must remain untouched.
- Commit messages end with: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`

---

### Task 1: Optimize the 30 style images into `assets/styles/`

**Files:**
- Create: `assets/styles/{style}-{male|female}.png` × 30 (style slugs: casual, smart-casual, streetwear, minimalist, classic, athleisure, professional, preppy, vintage, bohemian, edgy, romantic, glamorous, quiet-luxury, eclectic)
- Read-only source: `assets/glook-style-assets/*.png` (700×700, ~500KB each)

**Interfaces:**
- Consumes: nothing.
- Produces: 30 optimized PNGs at the exact paths Task 2's `require()` calls reference, e.g. `assets/styles/quiet-luxury-female.png`.

**Note:** `assets/styles/athleisure-male.png` and `assets/styles/athleisure-female.png` already exist (old assets with colliding names). Overwriting them with the new optimized images is intended.

- [ ] **Step 1: Resize and compress all 30 images**

```bash
cd /Users/ifyodia/colorsoflife
for f in assets/glook-style-assets/*.png; do
  base=$(basename "$f")
  sips -z 400 400 "$f" --out "assets/styles/$base" >/dev/null
  pngquant --force --skip-if-larger --strip --quality 60-85 --ext .png "assets/styles/$base" || true
done
```

(`--skip-if-larger` may leave the sips-only version for some files; that is acceptable. The `|| true` absorbs pngquant's non-zero exit code (98/99) when it skips.)

- [ ] **Step 2: Verify count, dimensions, and size**

```bash
cd /Users/ifyodia/colorsoflife
ls assets/styles/ | grep -E '^(casual|smart-casual|streetwear|minimalist|classic|athleisure|professional|preppy|vintage|bohemian|edgy|romantic|glamorous|quiet-luxury|eclectic)-(male|female)\.png$' | wc -l
sips -g pixelWidth -g pixelHeight assets/styles/quiet-luxury-female.png
du -ch assets/styles/*-male.png assets/styles/*-female.png | tail -1
```

Expected: count `30`; dimensions `400×400`; total for the 30 new files well under 5MB (target ~2–4MB). If any file is still >250KB, re-run pngquant on it with `--quality 50-75`.

- [ ] **Step 3: Commit (stage the 30 new files explicitly)**

```bash
cd /Users/ifyodia/colorsoflife
git add assets/styles/casual-male.png assets/styles/casual-female.png \
  assets/styles/smart-casual-male.png assets/styles/smart-casual-female.png \
  assets/styles/streetwear-male.png assets/styles/streetwear-female.png \
  assets/styles/minimalist-male.png assets/styles/minimalist-female.png \
  assets/styles/classic-male.png assets/styles/classic-female.png \
  assets/styles/athleisure-male.png assets/styles/athleisure-female.png \
  assets/styles/professional-male.png assets/styles/professional-female.png \
  assets/styles/preppy-male.png assets/styles/preppy-female.png \
  assets/styles/vintage-male.png assets/styles/vintage-female.png \
  assets/styles/bohemian-male.png assets/styles/bohemian-female.png \
  assets/styles/edgy-male.png assets/styles/edgy-female.png \
  assets/styles/romantic-male.png assets/styles/romantic-female.png \
  assets/styles/glamorous-male.png assets/styles/glamorous-female.png \
  assets/styles/quiet-luxury-male.png assets/styles/quiet-luxury-female.png \
  assets/styles/eclectic-male.png assets/styles/eclectic-female.png
git commit -m "feat(onboarding): add 15 optimized style images (400px, pngquant)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Create `styleCatalog.ts` with tests (TDD)

**Files:**
- Create: `src/components/onboarding/styleCatalog.ts`
- Test: `src/components/onboarding/__tests__/styleCatalog.test.ts`

**Interfaces:**
- Consumes: the 30 PNGs from Task 1.
- Produces: `export interface OnboardingStyle { id: string; label: string; description: string; maleImage: ImageSourcePropType; femaleImage: ImageSourcePropType }` and `export const onboardingStyles: OnboardingStyle[]` (length 15, ordered). Tasks 3 and 4 import both.

- [ ] **Step 1: Write the failing test**

Create `src/components/onboarding/__tests__/styleCatalog.test.ts`:

```ts
import { onboardingStyles } from '../styleCatalog';

describe('onboarding style catalog', () => {
  it('contains the 15 styles in most-common-first order', () => {
    expect(onboardingStyles.map((style) => style.id)).toEqual([
      'casual',
      'smart casual',
      'streetwear',
      'minimalist',
      'classic',
      'athleisure',
      'professional',
      'preppy',
      'vintage',
      'bohemian',
      'edgy',
      'romantic',
      'glamorous',
      'quiet luxury',
      'eclectic',
    ]);
  });

  it('uses lowercase space-separated tokens so search queries read naturally', () => {
    for (const style of onboardingStyles) {
      expect(style.id).not.toContain('-');
      expect(style.id).toBe(style.id.toLowerCase());
      expect(style.id.trim()).toBe(style.id);
    }
  });

  it('has a label, description, and both gender images for every style', () => {
    for (const style of onboardingStyles) {
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.description.length).toBeGreaterThan(0);
      expect(style.maleImage).toBeDefined();
      expect(style.femaleImage).toBeDefined();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: FAIL — `Cannot find module '../styleCatalog'`

- [ ] **Step 3: Write the catalog**

Create `src/components/onboarding/styleCatalog.ts`:

```ts
import type { ImageSourcePropType } from 'react-native';

export interface OnboardingStyle {
  id: string;
  label: string;
  description: string;
  maleImage: ImageSourcePropType;
  femaleImage: ImageSourcePropType;
}

// Single source of truth for onboarding/settings style choices.
// `id` is persisted to profile stylePreferences.styles and is fed verbatim
// into search queries (discoverFeedService) and personalization prompt text,
// so multi-word ids use spaces, never hyphens. Ordered most common first.
export const onboardingStyles: OnboardingStyle[] = [
  {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed pieces for everyday wear.',
    maleImage: require('../../../assets/styles/casual-male.png'),
    femaleImage: require('../../../assets/styles/casual-female.png'),
  },
  {
    id: 'smart casual',
    label: 'Smart Casual',
    description: 'Polished basics with a relaxed edge.',
    maleImage: require('../../../assets/styles/smart-casual-male.png'),
    femaleImage: require('../../../assets/styles/smart-casual-female.png'),
  },
  {
    id: 'streetwear',
    label: 'Streetwear',
    description: 'Relaxed, trend-led layers and silhouettes.',
    maleImage: require('../../../assets/styles/streetwear-male.png'),
    femaleImage: require('../../../assets/styles/streetwear-female.png'),
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Simple lines and understated dressing.',
    maleImage: require('../../../assets/styles/minimalist-male.png'),
    femaleImage: require('../../../assets/styles/minimalist-female.png'),
  },
  {
    id: 'classic',
    label: 'Classic',
    description: 'Timeless staples that never go out of style.',
    maleImage: require('../../../assets/styles/classic-male.png'),
    femaleImage: require('../../../assets/styles/classic-female.png'),
  },
  {
    id: 'athleisure',
    label: 'Athleisure',
    description: 'Sport-inspired styling with clean basics.',
    maleImage: require('../../../assets/styles/athleisure-male.png'),
    femaleImage: require('../../../assets/styles/athleisure-female.png'),
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Clean, polished looks for work and events.',
    maleImage: require('../../../assets/styles/professional-male.png'),
    femaleImage: require('../../../assets/styles/professional-female.png'),
  },
  {
    id: 'preppy',
    label: 'Preppy',
    description: 'Neat, collegiate-inspired and put-together.',
    maleImage: require('../../../assets/styles/preppy-male.png'),
    femaleImage: require('../../../assets/styles/preppy-female.png'),
  },
  {
    id: 'vintage',
    label: 'Vintage',
    description: 'Classic references with a retro feel.',
    maleImage: require('../../../assets/styles/vintage-male.png'),
    femaleImage: require('../../../assets/styles/vintage-female.png'),
  },
  {
    id: 'bohemian',
    label: 'Bohemian',
    description: 'Loose, expressive styling with texture.',
    maleImage: require('../../../assets/styles/bohemian-male.png'),
    femaleImage: require('../../../assets/styles/bohemian-female.png'),
  },
  {
    id: 'edgy',
    label: 'Edgy',
    description: 'Darker tones, sharp cuts, and attitude.',
    maleImage: require('../../../assets/styles/edgy-male.png'),
    femaleImage: require('../../../assets/styles/edgy-female.png'),
  },
  {
    id: 'romantic',
    label: 'Romantic',
    description: 'Soft textures, gentle colors, fine detail.',
    maleImage: require('../../../assets/styles/romantic-male.png'),
    femaleImage: require('../../../assets/styles/romantic-female.png'),
  },
  {
    id: 'glamorous',
    label: 'Glamorous',
    description: 'Sharper, dressier, more statement-led looks.',
    maleImage: require('../../../assets/styles/glamorous-male.png'),
    femaleImage: require('../../../assets/styles/glamorous-female.png'),
  },
  {
    id: 'quiet luxury',
    label: 'Quiet Luxury',
    description: 'Understated, refined, quality-first pieces.',
    maleImage: require('../../../assets/styles/quiet-luxury-male.png'),
    femaleImage: require('../../../assets/styles/quiet-luxury-female.png'),
  },
  {
    id: 'eclectic',
    label: 'Eclectic',
    description: 'Bold mixes of prints, eras, and color.',
    maleImage: require('../../../assets/styles/eclectic-male.png'),
    femaleImage: require('../../../assets/styles/eclectic-female.png'),
  },
];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git add src/components/onboarding/styleCatalog.ts src/components/onboarding/__tests__/styleCatalog.test.ts
git commit -m "feat(onboarding): shared style catalog with 15 curated styles

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Rewrite `VisualJourney.tsx` — catalog + virtualized FlatList

**Files:**
- Modify: `src/components/onboarding/VisualJourney.tsx` (full rewrite of body; props unchanged)
- Test: `src/components/onboarding/__tests__/styleCatalog.test.ts` (append one source-level test, matching the repo's convention in `settingsPreferencesOnboardingScreens.test.ts`)

**Interfaces:**
- Consumes: `onboardingStyles`, `OnboardingStyle` from `./styleCatalog` (Task 2).
- Produces: unchanged component contract — props `{ gender: string; initialSelectedStyles?: string[]; onStylesSelect: (styles: string[]) => void; onBack?: () => void; onSkip?: () => void; submitLabel?: string }`. `SettingsModal.tsx:1009` and `OnboardingFlow.tsx:417` keep working without edits.

- [ ] **Step 1: Append the failing source-level test**

Append inside the top-level `describe` in `src/components/onboarding/__tests__/styleCatalog.test.ts` (add `import fs from 'fs';` and `import path from 'path';` at the top of the file):

```ts
  it('VisualJourney renders from the catalog with a virtualized list', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'VisualJourney.tsx'), 'utf8');
    expect(source).toContain("from './styleCatalog'");
    expect(source).toContain('<FlatList');
    expect(source).toContain('initialNumToRender');
    expect(source).not.toContain('allStyleCategories');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: FAIL on the new test (`VisualJourney.tsx` still defines `allStyleCategories`, no FlatList)

- [ ] **Step 3: Rewrite VisualJourney.tsx**

Replace the entire contents of `src/components/onboarding/VisualJourney.tsx` with:

```tsx
import React, { useCallback, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';
import { onboardingStyles, type OnboardingStyle } from './styleCatalog';

interface VisualJourneyProps {
  gender: string;
  initialSelectedStyles?: string[];
  onStylesSelect: (styles: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
}

export default function VisualJourney({
  gender,
  initialSelectedStyles,
  onStylesSelect,
  onBack,
  onSkip,
  submitLabel = 'Continue',
}: VisualJourneyProps) {
  const [selectedStyles, setSelectedStyles] = useState<string[]>(initialSelectedStyles ?? []);

  const canContinue = selectedStyles.length > 0;

  const toggleStyle = useCallback((styleId: string) => {
    setSelectedStyles((current) =>
      current.includes(styleId)
        ? current.filter((id) => id !== styleId)
        : [...current, styleId]
    );
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: OnboardingStyle }) => {
      const isSelected = selectedStyles.includes(item.id);

      return (
        <TouchableOpacity
          style={[styles.card, isSelected && styles.cardSelected]}
          onPress={() => toggleStyle(item.id)}
          activeOpacity={0.85}
        >
          <Image
            source={gender === 'male' ? item.maleImage : item.femaleImage}
            style={styles.image}
            resizeMode="cover"
          />
          <View style={styles.cardBody}>
            <Text style={[styles.cardLabel, isSelected && styles.cardLabelSelected]}>
              {item.label}
            </Text>
            <Text style={styles.cardDescription}>{item.description}</Text>
          </View>
        </TouchableOpacity>
      );
    },
    [gender, selectedStyles, toggleStyle]
  );

  const footer = (
    <View style={styles.footerContent}>
      <Text style={styles.footerText}>
        {selectedStyles.length === 0
          ? 'Select at least one style to continue.'
          : `${selectedStyles.length} style${selectedStyles.length === 1 ? '' : 's'} selected`}
      </Text>
      <TouchableOpacity
        style={[styles.primaryButton, !canContinue && styles.primaryButtonDisabled]}
        onPress={() => canContinue && onStylesSelect(selectedStyles)}
        disabled={!canContinue}
        activeOpacity={0.85}
      >
        <Text
          style={[styles.primaryButtonText, !canContinue && styles.primaryButtonTextDisabled]}
        >
          {submitLabel}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <OnboardingLayout
      step={3}
      title="Choose your styles."
      subtitle="Pick as many directions as you want reflected in your recommendations."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
    >
      <FlatList
        data={onboardingStyles}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        extraData={selectedStyles}
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
      />
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 12,
  },
  columnWrapper: {
    justifyContent: 'space-between',
  },
  card: {
    width: '48%',
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: onboardingTheme.surface,
    marginBottom: 14,
  },
  cardSelected: {
    borderColor: onboardingTheme.accent,
    backgroundColor: onboardingTheme.surfaceMuted,
  },
  image: {
    width: '100%',
    height: 180,
  },
  cardBody: {
    padding: 14,
  },
  cardLabel: {
    color: onboardingTheme.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 6,
  },
  cardLabelSelected: {
    color: onboardingTheme.accent,
  },
  cardDescription: {
    color: onboardingTheme.muted,
    fontSize: 13,
    lineHeight: 18,
    minHeight: 54,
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
```

Changes vs. the old file: styles come from `styleCatalog` (the local `allStyleCategories` array and its per-style `gender: 'both'` filtering are deleted — every catalog style has both gender images); `ScrollView`+`.map()` becomes a virtualized `FlatList` (`numColumns={2}`, `initialNumToRender={6}`, `removeClippedSubviews`); the grid `gap` is replaced by `columnWrapperStyle` + `marginBottom` on cards (FlatList columns don't honor flex `gap` on a wrapping parent); the subtitle no longer says "Everything is on one screen now" (stale copy with 15 scrollable styles).

- [ ] **Step 4: Run tests and typecheck**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding && npx tsc --noEmit`
Expected: all onboarding tests PASS (including `onboardingLayoutSafeArea.test.ts`, `sizeSelectionCharts.test.ts`); tsc clean.

- [ ] **Step 5: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git add src/components/onboarding/VisualJourney.tsx src/components/onboarding/__tests__/styleCatalog.test.ts
git commit -m "feat(onboarding): render 15-style catalog via virtualized FlatList

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Derive `SettingsModal` style options from the catalog

**Files:**
- Modify: `src/components/ui/SettingsModal.tsx:252-261` (replace hardcoded `styleOptions` array)
- Test: `src/components/onboarding/__tests__/styleCatalog.test.ts` (append one source-level test)

**Interfaces:**
- Consumes: `onboardingStyles` from `src/components/onboarding/styleCatalog` (Task 2).
- Produces: `styleOptions` local const with the same shape as before (`Array<{ id: string; label: string }>`) — all existing usages at lines 1160–1168 keep working unmodified.

- [ ] **Step 1: Append the failing test**

Append inside the top-level `describe` in `src/components/onboarding/__tests__/styleCatalog.test.ts`:

```ts
  it('SettingsModal derives its style options from the catalog', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'ui', 'SettingsModal.tsx'),
      'utf8'
    );
    expect(source).toContain("from '../onboarding/styleCatalog'");
    expect(source).not.toContain("{ id: 'casual', label: 'Casual' }");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/styleCatalog.test.ts`
Expected: FAIL on the new test (SettingsModal still has the hardcoded 8-entry array)

- [ ] **Step 3: Replace the hardcoded array**

In `src/components/ui/SettingsModal.tsx`, replace lines 252–261:

```ts
const styleOptions = [
  { id: 'casual', label: 'Casual' },
  { id: 'professional', label: 'Professional' },
  { id: 'bohemian', label: 'Bohemian' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'glamorous', label: 'Glamorous' },
  { id: 'athleisure', label: 'Athleisure' },
  { id: 'streetwear', label: 'Streetwear' },
];
```

with:

```ts
const styleOptions = onboardingStyles.map(({ id, label }) => ({ id, label }));
```

and add this import next to the existing `import VisualJourney from '../onboarding/VisualJourney';` import block:

```ts
import { onboardingStyles } from '../onboarding/styleCatalog';
```

(SettingsModal already imports VisualJourney, which imports the catalog — no new bundle weight.)

- [ ] **Step 4: Run tests and typecheck**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding src/components/ui && npx tsc --noEmit`
Expected: PASS (including `settingsPreferencesOnboardingScreens.test.ts`); tsc clean.

- [ ] **Step 5: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git add src/components/ui/SettingsModal.tsx src/components/onboarding/__tests__/styleCatalog.test.ts
git commit -m "feat(settings): derive style chips from shared onboarding catalog

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Remove superseded style images + full verification

**Files:**
- Delete: 14 old files in `assets/styles/` (listed below — NOT the athleisure pair, which Task 1 overwrote in place)

**Interfaces:**
- Consumes: Tasks 2–4 complete (nothing references the old filenames anymore).
- Produces: clean asset directory; final green build.

- [ ] **Step 1: Verify nothing references the old filenames**

```bash
cd /Users/ifyodia/colorsoflife
grep -rn "casual-attire\|professional-portrait\|bohemian-style\|minimalist-outfit-style\|minimalist-fashion-style\|vintage-style-portrait\|glamorous-style\|streetwear-style-portrait" src/ App.tsx app.json 2>/dev/null
```

Expected: no output. If any hits appear, STOP and report — do not delete.

- [ ] **Step 2: Delete the 14 superseded files**

```bash
cd /Users/ifyodia/colorsoflife
git rm assets/styles/casual-attire-male.png assets/styles/casual-attire-female.png \
  assets/styles/professional-portrait-male.png assets/styles/professional-portrait-female.png \
  assets/styles/bohemian-style-male.png assets/styles/bohemian-style-female.png \
  assets/styles/minimalist-outfit-style-male.png assets/styles/minimalist-fashion-style-female.png \
  assets/styles/vintage-style-portrait-male.png assets/styles/vintage-style-portrait-female.png \
  assets/styles/glamorous-style-male.png assets/styles/glamorous-style-portrait-female.png \
  assets/styles/streetwear-style-portrait-male.png assets/styles/streetwear-style-portrait-female.png
```

If `assets/styles/` contains OTHER files not in this list and not part of the new 30, leave them and report their names.

- [ ] **Step 3: Full test suite + typecheck**

Run: `cd /Users/ifyodia/colorsoflife && npx tsc --noEmit && npm test -- --runInBand`
Expected: tsc clean; test suite passes (matches the pass/fail state of the suite before this feature — report any pre-existing failures separately).

- [ ] **Step 4: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git commit -m "chore(onboarding): remove superseded style images

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Manual verification (post-implementation, on device/simulator)

1. Fresh onboarding → styles step opens instantly, no image pop-in jank while scrolling the 15 cards.
2. Both genders show the correct image variants.
3. Select `Smart Casual` + `Quiet Luxury` → complete onboarding → Settings shows those chips selected.
4. Discover "For You" feed builds a query containing `smart casual` (readable, no hyphen).
