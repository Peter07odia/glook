import {
  signHotspotDetectionSource,
  verifyHotspotDetectionSource,
} from './hotspotAuthorization';

describe('authorized hotspot detection sources', () => {
  const secret = 'unit-test-discover-source-secret';
  const now = 1_700_000_000_000;
  const imageUrl = 'https://publisher.example/full-look.jpg';

  it('signs and verifies the exact image source before expiry', async () => {
    const source = await signHotspotDetectionSource(imageUrl, secret, now);

    expect(source.imageUrl).toBe(imageUrl);
    expect(source.authorization?.expiresAt).toBeGreaterThan(now);
    await expect(verifyHotspotDetectionSource(source, secret, now + 1)).resolves.toBe(true);
  });

  it('rejects expired or URL-substituted signed sources', async () => {
    const source = await signHotspotDetectionSource(imageUrl, secret, now);

    await expect(
      verifyHotspotDetectionSource(source, secret, source.authorization!.expiresAt + 1),
    ).resolves.toBe(false);
    await expect(
      verifyHotspotDetectionSource({ ...source, imageUrl: 'https://publisher.example/other.jpg' }, secret, now),
    ).resolves.toBe(false);
  });

  it('does not authorize non-HTTPS images', async () => {
    await expect(
      signHotspotDetectionSource('http://publisher.example/full-look.jpg', secret, now),
    ).rejects.toThrow('HTTPS');
  });
});
