export interface OperationRecoveryBinding {
  userId: string;
  tryOnResultId: string;
  operationName: string;
}

const encoder = new TextEncoder();

const canonicalPart = (value: string): string => {
  const byteLength = encoder.encode(value).byteLength;
  return `${byteLength}:${value}`;
};

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
};

const canonicalPayload = (binding: OperationRecoveryBinding): ArrayBuffer => toArrayBuffer(encoder.encode([
  canonicalPart(binding.userId),
  canonicalPart(binding.tryOnResultId),
  canonicalPart(binding.operationName),
].join('')));

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
};

const fromBase64Url = (token: string): ArrayBuffer | null => {
  if (!token || !/^[A-Za-z0-9_-]+$/u.test(token)) return null;
  const padding = (4 - (token.length % 4)) % 4;
  try {
    const binary = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padding));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return toArrayBuffer(bytes);
  } catch {
    return null;
  }
};

const importHmacKey = (secret: string, usage: KeyUsage[]): Promise<CryptoKey> =>
  crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage,
  );

const hasCompleteBinding = (binding: OperationRecoveryBinding): boolean =>
  Boolean(binding.userId && binding.tryOnResultId && binding.operationName);

// Operation names are Omni interaction ids, which are used as a URL path segment.
export const isValidVideoOperationName = (operationName: unknown): operationName is string =>
  typeof operationName === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._~-]*$/u.test(operationName);

export async function signOperationRecoveryToken(
  secret: string,
  binding: OperationRecoveryBinding,
): Promise<string> {
  if (!secret || !hasCompleteBinding(binding)) throw new Error('Invalid operation recovery signing input');
  const key = await importHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, canonicalPayload(binding));
  return toBase64Url(new Uint8Array(signature));
}

export async function verifyOperationRecoveryToken(
  secret: string,
  binding: OperationRecoveryBinding,
  token: string,
): Promise<boolean> {
  if (!secret || !hasCompleteBinding(binding)) return false;
  const signature = fromBase64Url(token);
  if (!signature || signature.byteLength !== 32) return false;
  try {
    const key = await importHmacKey(secret, ['verify']);
    return await crypto.subtle.verify('HMAC', key, signature, canonicalPayload(binding));
  } catch {
    return false;
  }
}

/** A job that never finished is treated as abandoned after this long. */
export const VIDEO_JOB_STALE_MS = 20 * 60 * 1000;

/**
 * True while a video job for this try-on is still running. The try-on row
 * holds one job at a time, so a second start must wait for it.
 */
export const isVideoJobInFlight = (
  metadata: Record<string, unknown>,
  nowMs: number,
): boolean => {
  if (metadata.video_generation_status !== 'processing') return false;
  const requestedAt = Date.parse(String(metadata.video_requested_at ?? ''));
  if (!Number.isFinite(requestedAt)) return false;
  return nowMs - requestedAt < VIDEO_JOB_STALE_MS;
};
