import type { Hotspot } from '../hotspotModel';
import {
  buildCustomCropPreparationRequest,
  buildFullImagePreparationRequest,
  buildHotspotPreparationRequest,
  getPreparedSelectionPreviewUrl,
  isValidSelectionBbox,
  toFlatLayConversionPayload,
} from '../garmentPreparationModel';

const sourceImageUrl = 'https://images.example/look.jpg';

function hotspot(overrides: Partial<Hotspot> = {}): Hotspot {
  return {
    label: 'skirt',
    description: 'pink maxi skirt',
    bbox: { x: 0.2, y: 0.3, w: 0.4, h: 0.5 },
    confidence: 0.94,
    kind: 'piece',
    detectionVersion: 2,
    ...overrides,
  };
}

describe('garment preparation request mapping', () => {
  it('maps a selected piece hotspot to a Discover crop preparation', () => {
    expect(
      buildHotspotPreparationRequest(sourceImageUrl, 'Floral Maxi Skirt', hotspot()),
    ).toEqual({
      sourceImageUrl,
      sourceTitle: 'Floral Maxi Skirt',
      sourceType: 'discover',
      composition: 'single_piece',
      label: 'skirt',
      members: undefined,
      selection: {
        mode: 'hotspot',
        bbox: { x: 0.2, y: 0.3, w: 0.4, h: 0.5 },
        detectionVersion: 2,
      },
    });
  });

  it('keeps a detected coordinated set distinct from a custom outfit crop', () => {
    const detectedSet = buildHotspotPreparationRequest(
      sourceImageUrl,
      'Two Piece Set',
      hotspot({ label: 'set', kind: 'set', members: ['top', 'skirt'] }),
    );
    const customOutfit = buildCustomCropPreparationRequest(
      sourceImageUrl,
      'Street Look',
      { x: 0.1, y: 0.1, w: 0.72, h: 0.8 },
    );

    expect(detectedSet.composition).toBe('detected_set');
    expect(detectedSet.members).toEqual(['top', 'skirt']);
    expect(customOutfit.composition).toBe('custom_outfit');
    expect(customOutfit.selection?.mode).toBe('custom_crop');
  });

  it('maps a Search product to full-image preparation without crop metadata', () => {
    expect(
      buildFullImagePreparationRequest({
        sourceImageUrl,
        sourceTitle: 'High Waisted Jeans',
        sourceType: 'search',
        label: 'High Waisted Jeans',
      }),
    ).toEqual({
      sourceImageUrl,
      sourceTitle: 'High Waisted Jeans',
      sourceType: 'search',
      composition: 'single_piece',
      label: 'High Waisted Jeans',
    });
  });

  it('accepts usable normalized crop bounds and rejects invalid or tiny bounds', () => {
    expect(isValidSelectionBbox({ x: 0, y: 0.1, w: 0.05, h: 0.9 })).toBe(true);
    expect(isValidSelectionBbox({ x: 0.1, y: 0.1, w: 0.049, h: 0.4 })).toBe(false);
    expect(isValidSelectionBbox({ x: -0.1, y: 0.1, w: 0.5, h: 0.5 })).toBe(false);
    expect(isValidSelectionBbox({ x: 0.8, y: 0.1, w: 0.4, h: 0.4 })).toBe(false);
  });

  it('translates custom outfit selection into the existing flat-lay function contract', () => {
    const request = buildCustomCropPreparationRequest(
      sourceImageUrl,
      'Layered festival look',
      { x: 0.1, y: 0.1, w: 0.72, h: 0.8 },
    );

    expect(toFlatLayConversionPayload({ ...request, fashionItemId: 'fashion-1' })).toEqual({
      fashionItemId: 'fashion-1',
      originalImageUrl: sourceImageUrl,
      itemKind: 'outfit_set',
      members: undefined,
      selection: {
        mode: 'custom_crop',
        bbox: { x: 0.1, y: 0.1, w: 0.72, h: 0.8 },
        label: 'Custom Outfit',
        composition: 'custom_outfit',
        detectionVersion: undefined,
      },
    });
  });

  it('uses a prepared selection crop as the wardrobe preview fallback', () => {
    expect(
      getPreparedSelectionPreviewUrl(
        { selected_crop_url: 'https://images.example/crop.png' },
        sourceImageUrl,
      ),
    ).toBe('https://images.example/crop.png');
    expect(getPreparedSelectionPreviewUrl({}, sourceImageUrl)).toBe(sourceImageUrl);
  });
});
