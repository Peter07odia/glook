# Wardrobe Brand Palette Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (\`- [ ]\`) syntax for tracking.

**Goal:** Replace decorative pink, blue, burgundy, and warm-brown Wardrobe colors with a shared white, black, and silver-grey brand palette while preserving red semantic danger states.

**Architecture:** Add one Wardrobe-specific palette module containing neutral, selection, overlay, and danger tokens. Active Wardrobe components import those tokens instead of declaring color literals, and source-level tests prevent accent-color drift.

**Tech Stack:** TypeScript, React Native, Jest, Expo.

---

## File Structure

- Create \`src/constants/wardrobePalette.ts\` as the single color source for active Wardrobe UI.
- Create \`src/constants/__tests__/wardrobePalette.test.ts\` to lock exact token values.
- Create \`src/components/wardrobe/__tests__/wardrobeBrandPaletteSource.test.ts\` to reject component-local color literals.
- Modify \`src/components/ui/CategoryEditModal.tsx\` for black/silver selection and action states.
- Modify \`WardrobeScreen.tsx\`, \`WardrobeControls.tsx\`, \`WardrobeFilterSheet.tsx\`, \`WardrobeItemCard.tsx\`, and \`WardrobeBulkActions.tsx\` to consume the shared palette.

### Task 1: Shared Wardrobe Palette

**Files:**
- Create: \`src/constants/wardrobePalette.ts\`
- Create: \`src/constants/__tests__/wardrobePalette.test.ts\`

- [ ] **Step 1: Write the failing palette contract test**

\`\`\`ts
import { wardrobePalette } from '../wardrobePalette';

describe('wardrobePalette', () => {
  it('uses the approved black, white, silver, and semantic red values', () => {
    expect(wardrobePalette).toEqual({
      canvas: '#FFFFFF',
      surface: '#F7F7F8',
      surfaceMuted: '#EFF0F2',
      border: '#D7D9DD',
      borderStrong: '#A9ADB4',
      ink: '#111111',
      muted: '#686D75',
      subtle: '#92969D',
      silver: '#B7BBC2',
      white: '#FFFFFF',
      danger: '#DC2626',
      dangerDark: '#991B1B',
      dangerSurface: '#FEF2F2',
      dangerBorder: '#FCA5A5',
      backdrop: 'rgba(0, 0, 0, 0.50)',
      backdropSoft: 'rgba(17, 17, 17, 0.42)',
      inkOverlay: 'rgba(17, 17, 17, 0.72)',
      whiteOverlay: 'rgba(255, 255, 255, 0.92)',
      whiteOverlayStrong: 'rgba(255, 255, 255, 0.94)',
      surfaceOverlay: 'rgba(247, 247, 248, 0.90)',
    });
  });
});
\`\`\`

- [ ] **Step 2: Run the test and confirm RED**

Run: \`npx jest src/constants/__tests__/wardrobePalette.test.ts --runInBand --forceExit\`

Expected: FAIL because \`wardrobePalette.ts\` does not exist.

- [ ] **Step 3: Implement the exact shared palette**

\`\`\`ts
export const wardrobePalette = {
  canvas: '#FFFFFF',
  surface: '#F7F7F8',
  surfaceMuted: '#EFF0F2',
  border: '#D7D9DD',
  borderStrong: '#A9ADB4',
  ink: '#111111',
  muted: '#686D75',
  subtle: '#92969D',
  silver: '#B7BBC2',
  white: '#FFFFFF',
  danger: '#DC2626',
  dangerDark: '#991B1B',
  dangerSurface: '#FEF2F2',
  dangerBorder: '#FCA5A5',
  backdrop: 'rgba(0, 0, 0, 0.50)',
  backdropSoft: 'rgba(17, 17, 17, 0.42)',
  inkOverlay: 'rgba(17, 17, 17, 0.72)',
  whiteOverlay: 'rgba(255, 255, 255, 0.92)',
  whiteOverlayStrong: 'rgba(255, 255, 255, 0.94)',
  surfaceOverlay: 'rgba(247, 247, 248, 0.90)',
} as const;
\`\`\`

- [ ] **Step 4: Run the palette test and confirm GREEN**

Expected: one suite and one test pass.

- [ ] **Step 5: Commit Task 1**

Run: \`git add src/constants/wardrobePalette.ts src/constants/__tests__/wardrobePalette.test.ts && git commit -m "feat(wardrobe): add monochrome brand palette"\`

### Task 2: Category Editor Brand States

**Files:**
- Modify: \`src/components/ui/CategoryEditModal.tsx\`
- Create: \`src/components/ui/__tests__/categoryEditModalPalette.test.ts\`

- [ ] **Step 1: Write the failing source test**

\`\`\`ts
import fs from 'fs';
import path from 'path';

describe('CategoryEditModal brand palette', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'CategoryEditModal.tsx'), 'utf8');

  it('uses shared black and silver selection states', () => {
    expect(source).toContain("import { wardrobePalette } from '../../constants/wardrobePalette'");
    expect(source).toContain('backgroundColor: wardrobePalette.surfaceMuted');
    expect(source).toContain('borderColor: wardrobePalette.ink');
    expect(source).toContain('backgroundColor: wardrobePalette.ink');
    expect(source).toContain('backgroundColor: wardrobePalette.silver');
  });

  it.each(['#FF6B9D', '#FFF1F7', '#DBEAFE', '#1E40AF'])('removes %s', value => {
    expect(source).not.toContain(value);
  });
});
\`\`\`

- [ ] **Step 2: Run the test and confirm RED**

Run: \`npx jest src/components/ui/__tests__/categoryEditModalPalette.test.ts --runInBand --forceExit\`

Expected: FAIL on the missing import and existing pink/blue values.

- [ ] **Step 3: Apply the category-editor palette**

Import \`wardrobePalette\`. Use \`surfaceMuted\` and \`ink\` for the selected row, \`ink\` for selected icon/label/check and Save, \`silver\` plus \`ink\` for the Current badge, and \`surface\`/\`border\`/\`muted\` for neutral states. Replace delete and error literals with \`danger\`, \`dangerDark\`, \`dangerSurface\`, and \`dangerBorder\`. Use palette overlay and white tokens for the modal and activity indicator.

- [ ] **Step 4: Run the test and confirm GREEN**

Expected: both source-contract tests pass.

- [ ] **Step 5: Commit Task 2**

Run: \`git add src/components/ui/CategoryEditModal.tsx src/components/ui/__tests__/categoryEditModalPalette.test.ts && git commit -m "style(wardrobe): apply brand palette to category editor"\`

### Task 3: Active Wardrobe Surface Palette

**Files:**
- Modify: \`src/components/screens/WardrobeScreen.tsx\`
- Modify: \`src/components/wardrobe/WardrobeControls.tsx\`
- Modify: \`src/components/wardrobe/WardrobeFilterSheet.tsx\`
- Modify: \`src/components/wardrobe/WardrobeItemCard.tsx\`
- Modify: \`src/components/wardrobe/WardrobeBulkActions.tsx\`
- Create: \`src/components/wardrobe/__tests__/wardrobeBrandPaletteSource.test.ts\`

- [ ] **Step 1: Write the failing active-surface test**

\`\`\`ts
import fs from 'fs';
import path from 'path';

const files = [
  path.join(__dirname, '..', '..', 'screens', 'WardrobeScreen.tsx'),
  path.join(__dirname, '..', '..', 'ui', 'CategoryEditModal.tsx'),
  path.join(__dirname, '..', 'WardrobeControls.tsx'),
  path.join(__dirname, '..', 'WardrobeFilterSheet.tsx'),
  path.join(__dirname, '..', 'WardrobeItemCard.tsx'),
  path.join(__dirname, '..', 'WardrobeBulkActions.tsx'),
];

describe('active Wardrobe brand palette', () => {
  it.each(files)('%s imports the shared palette', file => {
    expect(fs.readFileSync(file, 'utf8')).toContain('wardrobePalette');
  });

  it.each(files)('%s contains no component-local hex colors', file => {
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it.each(files)('%s contains no component-local rgb colors', file => {
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/rgba?\(/);
  });
});
\`\`\`

- [ ] **Step 2: Run the source test and confirm RED**

Run: \`npx jest src/components/wardrobe/__tests__/wardrobeBrandPaletteSource.test.ts --runInBand --forceExit\`

Expected: FAIL because all five files still declare local colors.

- [ ] **Step 3: Replace active Wardrobe color literals**

Import \`wardrobePalette\` in all five files. Map white/off-white canvas to \`canvas\`; warm cards, skeletons, chips, and tags to \`surface\` or \`surfaceMuted\`; borders to \`border\` or \`borderStrong\`; brown/pink/blue active states and non-error actions to \`ink\`; secondary and tertiary text to \`muted\` and \`subtle\`; count badges to \`silver\`; active Favorites to \`ink\` with \`white\`; and loading/retry actions to \`ink\`. Map error/delete states to the four danger tokens and map local rgba strings to the five overlay tokens.

Keep layout, copy, state logic, accessibility, and touch behavior unchanged.

- [ ] **Step 4: Run the source test and confirm GREEN**

Expected: 18 parameterized checks pass across six files.

- [ ] **Step 5: Run existing component contracts**

Run: \`npx jest src/components/screens/__tests__/wardrobeSmartGridSource.test.ts src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts --runInBand --runTestsByPath --forceExit\`

Expected: all existing component contracts pass.

- [ ] **Step 6: Commit Task 3**

Run: \`git add src/components/screens/WardrobeScreen.tsx src/components/wardrobe && git commit -m "style(wardrobe): apply monochrome brand palette"\`

### Task 4: Verification

- [ ] **Step 1:** Run the existing 10-suite wardrobe command plus the three new palette test files; expect every suite to pass.
- [ ] **Step 2:** Run \`npx tsc --noEmit --pretty false\` and confirm no diagnostics mention the palette or changed Wardrobe files.
- [ ] **Step 3:** Run \`npx expo export --platform ios --output-dir /tmp/glook-wardrobe-brand-palette\`; expect a successful iOS export.
- [ ] **Step 4:** Run \`git status --short\`, \`git diff --check\`, and \`git log -5 --oneline\`; expect only committed palette work in the isolated branch.
