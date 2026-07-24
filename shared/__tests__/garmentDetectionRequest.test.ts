import {
  buildGarmentDetectionRequest,
  extractGarmentDetectionImageUrls,
} from '../garmentDetectionRequest';

describe('garment detection request contract', () => {
  const firstUrl = 'https://images.example/look-one.jpg';
  const secondUrl = 'https://images.example/look-two.jpg';

  it('builds the URL-array payload accepted by the deployed Edge Function', () => {
    expect(buildGarmentDetectionRequest([
      {
        imageUrl: firstUrl,
        authorization: { expiresAt: 123, signature: 'signed-source-metadata' },
      },
      { imageUrl: secondUrl },
    ] as Array<{
      imageUrl: string;
      authorization?: { expiresAt: number; signature: string };
    }>)).toEqual({
      imageUrls: [firstUrl, secondUrl],
    });
  });

  it('reads both URL arrays and structured sources during rolling deployments', () => {
    expect(extractGarmentDetectionImageUrls({
      imageUrls: [firstUrl, secondUrl],
    })).toEqual([firstUrl, secondUrl]);

    expect(extractGarmentDetectionImageUrls({
      sources: [{ imageUrl: firstUrl }, { imageUrl: secondUrl }],
    })).toEqual([firstUrl, secondUrl]);
  });

  it('falls back to a single URL and rejects empty payloads', () => {
    expect(extractGarmentDetectionImageUrls({ imageUrl: firstUrl })).toEqual([firstUrl]);
    expect(extractGarmentDetectionImageUrls({ sources: [] })).toEqual([]);
    expect(extractGarmentDetectionImageUrls(null)).toEqual([]);
  });
});
