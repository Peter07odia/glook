import { getScreenshotCropRect, getScreenshotProductName } from '../screenshotCrop';

describe('getScreenshotCropRect', () => {
  // The real green dress screenshot: 945x2048, product photo box from Gemini.
  const shot = { isScreenshot: true, productPhotoBox: [159, 107, 703, 882] };

  it('converts the 0-1000 box to pixels with a small edge trim', () => {
    expect(getScreenshotCropRect(shot, 945, 2048)).toEqual({
      originX: 108, originY: 337, width: 718, height: 1092,
    });
  });

  it('never crops a normal photo', () => {
    expect(getScreenshotCropRect({ ...shot, isScreenshot: false }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect(null, 945, 2048)).toBeNull();
  });

  it('skips boxes that are missing, malformed, inverted, or out of range', () => {
    expect(getScreenshotCropRect({ isScreenshot: true }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: [1, 2, 3] }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: [700, 100, 160, 900] }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: [0, 0, 1200, 900] }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: ['a', 0, 500, 500] }, 945, 2048)).toBeNull();
  });

  it('skips a box that is nearly the whole image or a tiny swatch', () => {
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: [0, 0, 990, 990] }, 945, 2048)).toBeNull();
    expect(getScreenshotCropRect({ isScreenshot: true, productPhotoBox: [800, 50, 850, 120] }, 945, 2048)).toBeNull();
  });

  it('skips when the image size is unknown or the crop would be too small', () => {
    expect(getScreenshotCropRect(shot, undefined, 2048)).toBeNull();
    expect(getScreenshotCropRect(shot, 300, 400)).toBeNull();
  });
});

describe('getScreenshotProductName', () => {
  it('returns the printed product title for screenshots', () => {
    expect(getScreenshotProductName({
      isScreenshot: true,
      visibleProductName: '  Crystal Embroidery   Halterneck Gown ',
    })).toBe('Crystal Embroidery Halterneck Gown');
  });

  it('cuts off other fields the model spilled into the title', () => {
    expect(getScreenshotProductName({
      isScreenshot: true,
      visibleProductName: 'Crystal Embroidery Halterneck Gown Detail_closeup: false Colors: {primary: green}',
    })).toBe('Crystal Embroidery Halterneck Gown');
  });

  it('ignores titles on normal photos and unusable values', () => {
    expect(getScreenshotProductName({ isScreenshot: false, visibleProductName: 'Gown' })).toBeNull();
    expect(getScreenshotProductName({ isScreenshot: true, visibleProductName: 'ab' })).toBeNull();
    expect(getScreenshotProductName({ isScreenshot: true, visibleProductName: '{"x":1}' })).toBeNull();
  });

  it('caps long titles at 80 characters', () => {
    const name = getScreenshotProductName({ isScreenshot: true, visibleProductName: 'Dress '.repeat(30) });
    expect(name!.length).toBeLessThanOrEqual(80);
  });
});
