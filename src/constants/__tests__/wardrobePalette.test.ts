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
