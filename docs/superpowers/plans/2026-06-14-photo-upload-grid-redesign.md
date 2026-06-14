# Photo Upload Grid Redesign Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the overflowing horizontal upload-slot row + separate examples section with a single 2×2 grid where each tile shows a faded example image as its empty state, and tapping it adds the user's own photo.

**Architecture:** Pure UI change in one component (`PhotoUploadScreen.tsx`) plus one new image asset (`assets/face-view.png`, Gemini-generated). The upload/picker logic, the `photos` state shape, and the `onPhotosUploaded` contract are unchanged — only the rendering of slots changes. No edge-function or service changes.

**Tech Stack:** React Native + Expo, TypeScript, expo-image-picker (existing), Gemini image API (one-time asset generation).

---

## Current problems (from device screenshot)
1. `photoSlot` is `width: '30%'` in a non-wrapping `flexDirection: 'row'` `space-between` container built for 3 slots. The 4th slot (added with Face Selfie) overflows and clips ("Back V…(Optio…").
2. Examples are a separate section below the slots — disconnected from the action.
3. 4 upload slots but only 3 example images (no face example).

## Locked decisions
- 2×2 grid; each tile = example-as-empty-state.
- Empty state: faded example image (~40% opacity) as background + ⊕ icon + label overlaid.
- Filled state: user photo at full opacity + ✓ badge + × remove (preserve current filled behavior).
- Tile order: Front (Required), Face Selfie (Optional), Side (Optional), Back (Optional).
- Generate `assets/face-view.png` via Gemini, 2:3 to match existing 1024×1536 examples.

---

## Task 1: Generate the face-selfie example asset

**Files:** Create `assets/face-view.png`

- [ ] **Step 1: Generate via Gemini, CONDITIONED ON the existing front example, and save**

The face selfie example MUST depict the SAME person/style as the existing examples. Feed `assets/front-view.png` (the existing front example, which shows the face) into the generation as a reference image so the output is a close-up of that same model. Save as `assets/face-view.png`, 2:3 to match the 1024×1536 examples.

Run (controller executes this directly):
```bash
KEY=$(grep -hE "EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY|^GEMINI_API_KEY" .env .env.local 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'"'"' ')
python3 - "$KEY" <<'PY'
import sys, json, base64, urllib.request
key = sys.argv[1]
ref_b64 = base64.b64encode(open('assets/front-view.png','rb').read()).decode()
payload = {
  "contents": [{"role":"user","parts":[
    {"inlineData":{"mimeType":"image/png","data":ref_b64}},
    {"text":"Using the SAME person shown in this reference image (same face, skin tone, hair, gender), produce a clean head-and-shoulders FACE SELFIE example: the person looking directly at the camera with a natural soft smile, evenly lit, plain neutral beige studio background matching the reference, wearing a plain white t-shirt. Photorealistic, no text, no props, no phone visible. Vertical 2:3 portrait, close-up on the face and shoulders."}
  ]}],
  "generationConfig":{"responseModalities":["IMAGE"],"imageConfig":{"aspectRatio":"2:3","imageSize":"2K"}}
}
req = urllib.request.Request(
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image:generateContent",
  data=json.dumps(payload).encode(),
  headers={"x-goog-api-key":key,"Content-Type":"application/json"})
d = json.load(urllib.request.urlopen(req))
parts=[x for x in d.get('candidates',[{}])[0].get('content',{}).get('parts',[]) if 'inlineData' in x]
if parts:
    open('assets/face-view.png','wb').write(base64.b64decode(parts[0]['inlineData']['data']))
    print('OK wrote assets/face-view.png')
else:
    print('ERR', d.get('error',{}).get('message'), d.get('candidates',[{}])[0].get('finishReason'))
PY
sips -g pixelWidth -g pixelHeight assets/face-view.png
```
Expected: `assets/face-view.png` exists at 2:3, depicting the SAME model as `front-view.png`. Controller VISUALLY reviews it (Read the image); regenerate if it's a different person, has text/props/phone, or doesn't match the example style.

- [ ] **Step 2: Commit the asset**

```bash
git add assets/face-view.png
git commit -m "feat(avatar): add face-selfie example image for photo upload grid

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Wire the face example image + restructure slot data

**Files:** Modify `src/components/tryOn/PhotoUploadScreen.tsx`

The component currently keeps `photos` (PhotoSlot[]) and a SEPARATE `exampleImages` array. We will attach the example image to each slot so the grid renders example + slot together.

- [ ] **Step 1: Add the face example require + attach examples to slots**

Find the example requires (lines 51-59):
```ts
  const frontViewImage = require('../../../assets/front-view.png');
  const sideViewImage = require('../../../assets/side-view.png');
  const backViewImage = require('../../../assets/back-view.png');

  const exampleImages = [
    frontViewImage, // Front view
    sideViewImage,  // Side view
    backViewImage,  // Back view
  ];
```
Replace with (add face require; remove the now-unused flat `exampleImages` array — the examples move onto slots):
```ts
  const frontViewImage = require('../../../assets/front-view.png');
  const faceViewImage = require('../../../assets/face-view.png');
  const sideViewImage = require('../../../assets/side-view.png');
  const backViewImage = require('../../../assets/back-view.png');
```

- [ ] **Step 2: Extend PhotoSlot to carry an example + required flag**

Find the `PhotoSlot` interface (around line 34):
```ts
interface PhotoSlot {
  id: 'front' | 'side' | 'back' | 'face';
  title: string;
  image: string | null;
}
```
Replace with:
```ts
interface PhotoSlot {
  id: 'front' | 'side' | 'back' | 'face';
  title: string;
  image: string | null;
  example: number; // require()'d asset module id for the example photo
  required?: boolean;
}
```

- [ ] **Step 3: Populate the slots with example + required**

The `useState<PhotoSlot[]>` initializer (lines 41-46) currently lacks examples. The require()'d images are defined INSIDE the component body (after the useState). Move the four `require(...)` lines ABOVE the `useState` call (still inside the component, just before `const [photos, setPhotos] = ...`), then set the initializer to:
```ts
  const [photos, setPhotos] = useState<PhotoSlot[]>([
    { id: 'front', title: 'Front View', image: null, example: frontViewImage, required: true },
    { id: 'face', title: 'Face Selfie', image: null, example: faceViewImage },
    { id: 'side', title: 'Side View', image: null, example: sideViewImage },
    { id: 'back', title: 'Back View', image: null, example: backViewImage },
  ]);
```
(Titles drop the "(Optional)" suffix — optionality is shown by a subtitle in the tile; only Front is required.)

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep -c "error TS"` — must stay 148 (baseline). If it rises, inspect `grep "PhotoUploadScreen"` and fix only new errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/tryOn/PhotoUploadScreen.tsx
git commit -m "refactor(avatar): attach example image + required flag to each photo slot

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Render slots as a 2×2 example-as-empty-state grid

**Files:** Modify `src/components/tryOn/PhotoUploadScreen.tsx` (the `renderPhotoSlot` function + styles, and remove the separate examples JSX section).

- [ ] **Step 1: Rewrite renderPhotoSlot**

Replace the existing `renderPhotoSlot` (around lines 130-158) with a version that shows the faded example in the empty state and the user photo when filled:
```tsx
  const renderPhotoSlot = (photo: PhotoSlot) => (
    <TouchableOpacity
      key={photo.id}
      style={[styles.gridTile, photo.image && styles.gridTileFilled]}
      activeOpacity={0.85}
      onPress={() => setShowImagePicker(photo.id)}
    >
      {photo.image ? (
        <>
          <Image source={{ uri: photo.image }} style={styles.tileImage} />
          <TouchableOpacity
            style={styles.removeButton}
            onPress={() => removePhoto(photo.id)}
          >
            <X size={16} color="#fff" />
          </TouchableOpacity>
          <View style={styles.successIndicator}>
            <Check size={16} color="#fff" />
          </View>
        </>
      ) : (
        <>
          <Image source={photo.example} style={styles.tileExampleImage} />
          <View style={styles.tileOverlay}>
            <View style={styles.plusIcon}>
              <Plus size={28} color={colors.primary} />
            </View>
            <Text style={styles.tileTitle}>{photo.title}</Text>
            <Text style={styles.tileSubtitle}>
              {photo.required ? 'Required' : 'Optional'}
            </Text>
          </View>
        </>
      )}
    </TouchableOpacity>
  );
```

- [ ] **Step 2: Replace the slots container + delete the separate examples section**

Find the JSX block (around lines 237-257) that renders `photoSlotsContainer` AND the `examplesSection` (the "See examples of good photos" heading + horizontal scroll). Replace BOTH with a single grid container plus the privacy note:
```tsx
          {/* 2x2 example-as-slot grid */}
          <View style={styles.photoGrid}>
            {photos.map(renderPhotoSlot)}
          </View>

          <Text style={styles.privacyNote}>Photos are deleted after processing</Text>
```
Remove the now-unused `instructionsSection` bullet list ONLY IF it duplicates the grid hints — KEEP the top "Upload your photo for avatar creation" subtitle and the bullet guidance (Full body / Side & back / Plain background). The privacy note may already exist in `instructionsSection`; if so, do not duplicate it — leave the original placement and skip adding it again here. (Read the current JSX and avoid double-rendering the privacy note.)

- [ ] **Step 3: Add grid styles, remove dead styles**

Add these styles to the StyleSheet:
```ts
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 24,
  },
  gridTile: {
    width: '48%',
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.background.off,
    position: 'relative',
  },
  gridTileFilled: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileExampleImage: {
    width: '100%',
    height: '100%',
    opacity: 0.4,
    resizeMode: 'cover',
  },
  tileOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  tileTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    marginTop: 8,
  },
  tileSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
```
Then DELETE the now-unused styles: `photoSlotsContainer`, `photoSlot`, `photoSlotFilled`, `photoSlotTitle`, `uploadedImage`, `examplesSection`, `examplesTitle`, `examplesScroll`, `examplesContent`, `exampleImageContainer`, `exampleImage`. KEEP `plusIcon`, `removeButton`, `successIndicator` (reused by the new tile). If `plusIcon` had `marginBottom`, that's fine. Before deleting any style, grep the file to confirm it's no longer referenced.

Run to confirm no dangling references:
`grep -nE "photoSlotsContainer|styles.photoSlot\b|photoSlotFilled|photoSlotTitle|uploadedImage|examplesSection|examplesTitle|examplesScroll|examplesContent|exampleImageContainer|styles.exampleImage\b" src/components/tryOn/PhotoUploadScreen.tsx`
Expected: no matches after edits.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep -c "error TS"` — must stay 148.

- [ ] **Step 5: Commit**

```bash
git add src/components/tryOn/PhotoUploadScreen.tsx
git commit -m "feat(avatar): 2x2 example-as-slot photo upload grid (fixes 4-slot overflow)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: Verify

- [ ] **Step 1: Full type-check + relevant tests**

Run: `npx tsc --noEmit 2>&1 | grep -c "error TS"` (must be 148) and `npm test -- --runInBand avatar-analysis.test.ts avatarAnalysisState.test.ts` (must pass; this UI file has no unit tests, but confirm nothing else broke).

- [ ] **Step 2: Device manual checks**
- Photo Upload modal shows a 2×2 grid; no horizontal clipping; all 4 labels fully visible.
- Each empty tile shows its faded example image with ⊕ + title + Required/Optional.
- Tapping a tile opens the camera/gallery picker; selecting a photo replaces the example with the user's photo at full opacity + ✓ badge.
- × removes the photo and restores the faded example.
- "Create Avatar" stays disabled until Front is filled (existing `hasMinimumPhotos` logic unchanged).
- Face tile's example looks like a sensible face-selfie reference.

---

## Notes for the implementer
- Dirty worktree: stage ONLY the listed files per task. Never `git add -A`.
- Do NOT change `handlePhotoSelection`, `removePhoto`, `handleProcessPhotos`, `hasMinimumPhotos`, or the `onPhotosUploaded` contract — slot IDs are unchanged, so downstream (`handlePhotosUploaded` → face/side/back) keeps working.
- `colors` import already exists in the file; reuse `colors.primary`, `colors.text.primary`, `colors.textSecondary`, `colors.background.off`.
- Icons `Plus`, `X`, `Check` are already imported from lucide-react-native.
