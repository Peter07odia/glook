export type HotspotDetectionSource = {
  imageUrl: string;
  authorization?: {
    expiresAt: number;
    signature: string;
  };
};

export const HOTSPOT_SOURCE_TTL_MS = 24 * 60 * 60 * 1000;

function requireHttpsImageUrl(imageUrl: string): void {
  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    throw new Error('Hotspot source must be a valid HTTPS URL');
  }
  if (url.protocol !== 'https:') {
    throw new Error('Hotspot source must be a valid HTTPS URL');
  }
}

function signaturePayload(imageUrl: string, expiresAt: number): Uint8Array {
  return new TextEncoder().encode(`hotspot-source-v1\n${expiresAt}\n${imageUrl}`);
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256Hex(payload: Uint8Array, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, payload));
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function signHotspotDetectionSource(
  imageUrl: string,
  secret: string,
  now = Date.now(),
): Promise<HotspotDetectionSource> {
  requireHttpsImageUrl(imageUrl);
  if (!secret) throw new Error('Hotspot source signing secret is not configured');

  const expiresAt = now + HOTSPOT_SOURCE_TTL_MS;
  const signature = await hmacSha256Hex(signaturePayload(imageUrl, expiresAt), secret);
  return { imageUrl, authorization: { expiresAt, signature } };
}

export async function verifyHotspotDetectionSource(
  source: HotspotDetectionSource,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  try {
    requireHttpsImageUrl(source.imageUrl);
  } catch {
    return false;
  }
  const authorization = source.authorization;
  if (
    !secret ||
    !authorization ||
    !Number.isFinite(authorization.expiresAt) ||
    authorization.expiresAt < now ||
    typeof authorization.signature !== 'string'
  ) {
    return false;
  }

  const expected = await hmacSha256Hex(
    signaturePayload(source.imageUrl, authorization.expiresAt),
    secret,
  );
  return constantTimeEqual(expected, authorization.signature);
}
