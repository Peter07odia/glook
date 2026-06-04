import {
  buildSimilarResultRows,
  getInspectorPresentation,
  initialInspectorState,
  inspectorReducer,
  selectInitialHotspot,
  selectHotspotDetectionSource,
  shouldEnableHotspotInspection,
} from '../inspectorState';

describe('Discover inspector states', () => {
  const hotspot = {
    label: 'blazer',
    description: 'linen blazer',
    bbox: { x: 0.2, y: 0.1, w: 0.4, h: 0.5 },
    confidence: 0.9,
    kind: 'piece' as const,
    detectionVersion: 2,
  };
  const makeHotspot = (label: string, kind: 'piece' | 'set' = 'piece') => ({
    ...hotspot,
    label,
    description: label,
    kind,
    members: kind === 'set' ? ['top', 'skirt'] : undefined,
  });

  it('clears item inspection before the look preview can be closed', () => {
    const selected = inspectorReducer(initialInspectorState, { type: 'select', hotspot });
    expect(selected.mode).toBe('selected');
    expect(inspectorReducer(selected, { type: 'clear' })).toEqual(initialInspectorState);
  });

  it('returns expansion and selected matches to the detected selection', () => {
    const selected = inspectorReducer(initialInspectorState, { type: 'select', hotspot });
    const expanded = inspectorReducer(selected, { type: 'expand' });
    expect(expanded.mode).toBe('expanded');
    expect(inspectorReducer(expanded, { type: 'closeExpanded' }).mode).toBe('selected');

    const match = { id: 'p1', title: 'Match', brand: 'Store', url: 'https://shop.example/item' };
    const withMatch = inspectorReducer(selected, { type: 'selectMatch', match });
    expect(withMatch.mode).toBe('selectedMatch');
    expect(inspectorReducer(withMatch, { type: 'backToSelection' }).mode).toBe('selected');
  });

  it('uses a clean expanded image and a two-column similar results grid', () => {
    expect(getInspectorPresentation({ hasSelection: true, expanded: false })).toEqual({
      showExpandControl: true,
      showHotspotOverlay: true,
    });
    expect(getInspectorPresentation({ hasSelection: true, expanded: true })).toEqual({
      showExpandControl: false,
      showHotspotOverlay: false,
    });
    expect(buildSimilarResultRows(['first', 'second', 'third'])).toEqual([
      ['first', 'second'],
      ['third'],
    ]);
  });

  it('initially selects a coordinated set named by the Discover product title', () => {
    const set = makeHotspot('set', 'set');
    const selected = selectInitialHotspot(
      [makeHotspot('bag'), makeHotspot('skirt'), set],
      "Fashion Nova Women's Carmencita Chiffon Maxi Skirt Set",
    );

    expect(selected).toBe(set);
  });

  it('selects the title-matched garment instead of an unrelated accessory', () => {
    const jeans = makeHotspot('jeans');
    const selected = selectInitialHotspot(
      [makeHotspot('bag'), jeans],
      "Women's High Waisted Jeans",
    );

    expect(selected).toBe(jeans);
  });

  it.each([
    ["Women's Linen Pants", 'trousers'],
    ["Women's Relaxed Tee", 'top'],
    ["Women's Denim Jacket", 'jeans'],
  ])('matches common title wording in %s to the %s hotspot', (title, label) => {
    const selected = selectInitialHotspot(
      [makeHotspot('bag'), makeHotspot(label)],
      title,
    );

    expect(selected?.label).toBe(label);
  });

  it('prefers an explicit garment title match over a material alias', () => {
    const jacket = makeHotspot('jacket');

    expect(
      selectInitialHotspot([makeHotspot('jeans'), jacket], "Women's Denim Jacket"),
    ).toBe(jacket);
  });

  it('recognizes two-piece wording as a coordinated set', () => {
    const set = makeHotspot('set', 'set');

    expect(
      selectInitialHotspot([makeHotspot('skirt'), set], 'Printed Two-Piece Outfit'),
    ).toBe(set);
  });

  it.each(['Red Leather Loafers', 'Pointed Toe Heels'])(
    'selects a shoes hotspot for footwear title %s',
    (title) => {
      const shoes = makeHotspot('shoes');
      expect(selectInitialHotspot([makeHotspot('bag'), shoes], title)).toBe(shoes);
    },
  );

  it('falls back to a set, then the first available hotspot for unmatched titles', () => {
    const set = makeHotspot('set', 'set');
    const bag = makeHotspot('bag');

    expect(selectInitialHotspot([bag, set], 'Summer Occasion Look')).toBe(set);
    expect(selectInitialHotspot([bag, makeHotspot('shoes')], 'Summer Occasion Look')).toBe(bag);
  });

  it('returns no initial selection when no hotspots were detected', () => {
    expect(selectInitialHotspot([], 'Summer Dress')).toBeNull();
  });

  it('enables inspection for lifestyle image results but not standard products', () => {
    expect(shouldEnableHotspotInspection({
      source: 'google_images',
      image: 'https://images.example/look.jpg',
    })).toBe(true);
    expect(shouldEnableHotspotInspection({
      source: 'google_shopping',
      image: 'https://images.example/item.jpg',
    })).toBe(false);
    expect(shouldEnableHotspotInspection({
      source: 'amazon',
      image: 'https://images.example/item.jpg',
    })).toBe(false);
  });

  it('enables inspection when a deployed lifestyle response omitted its source marker', () => {
    expect(shouldEnableHotspotInspection({
      image: 'https://images.example/editorial-look.jpg',
      brand: '',
      price: undefined,
    })).toBe(true);
  });

  it('uses only an authorized source for the exact displayed look', () => {
    const source = {
      imageUrl: 'https://publisher.example/full-look.jpg',
      authorization: { expiresAt: 123, signature: 'sig' },
    };
    expect(
      selectHotspotDetectionSource(
        'https://publisher.example/full-look.jpg',
        source,
      ),
    ).toBe(source);
    expect(
      selectHotspotDetectionSource(
        'https://publisher.example/full-look.jpg',
        { imageUrl: 'https://encrypted-tbn0.gstatic.com/look.jpg' },
      ),
    ).toEqual({ imageUrl: 'https://publisher.example/full-look.jpg' });
  });
});
