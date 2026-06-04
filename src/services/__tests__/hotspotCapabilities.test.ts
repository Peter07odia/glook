import {
  filterSelectableHotspots,
  getHotspotCapabilities,
} from '../hotspotCapabilities';

describe('hotspot capabilities', () => {
  it('offers try-on for supported apparel', () => {
    expect(getHotspotCapabilities('shirt')).toMatchObject({
      selectable: true,
      tryOnSupported: true,
    });
    expect(getHotspotCapabilities('jeans')).toMatchObject({
      selectable: true,
      tryOnSupported: true,
    });
  });

  it('keeps shoes selectable for shopping without offering try-on', () => {
    expect(getHotspotCapabilities('shoes')).toEqual({
      selectable: true,
      tryOnSupported: false,
      shopSimilarSupported: true,
      unsupportedTryOnMessage:
        'Try On is not available for footwear yet. Save this pair to Wardrobe or shop similar styles.',
    });
  });

  it('keeps accessories visible as shopping hotspots', () => {
    expect(getHotspotCapabilities('bag')).toMatchObject({
      selectable: true,
      tryOnSupported: false,
      shopSimilarSupported: true,
      unsupportedTryOnMessage:
        'Try On is not available for accessories yet. Save this item to Wardrobe or shop similar styles.',
    });
    expect(getHotspotCapabilities('hat')).toMatchObject({
      selectable: true,
      tryOnSupported: false,
      shopSimilarSupported: true,
    });
  });

  it('supports a coordinated set as one try-on and shopping selection', () => {
    expect(getHotspotCapabilities('set')).toEqual({
      selectable: true,
      tryOnSupported: true,
      shopSimilarSupported: true,
    });
  });

  it('filters non-product detections without hiding shoppable accessories', () => {
    expect(
      filterSelectableHotspots([
        { label: 'shirt' },
        { label: 'bag' },
        { label: 'person' },
      ]),
    ).toEqual([{ label: 'shirt' }, { label: 'bag' }]);
  });
});
