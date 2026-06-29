/**
 * Apple App Store Server API verification helpers (StoreKit 2).
 *
 * Two layers:
 *  - Pure logic (decodeJwsPayload, isTransactionActive, evaluateAppleTransaction)
 *    — no I/O, unit-tested in appleVerification.node.test.ts.
 *  - Runtime (signAppleJwt, getAppleTransaction) — ES256-signs a JWT and calls
 *    Apple's server API. Mirrors the RS256 pattern in validate-google-play-purchase.
 *
 * Required env (Supabase secrets): APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID,
 * APPLE_IAP_BUNDLE_ID, APPLE_IAP_PRIVATE_KEY (.p8 PEM contents).
 */

// ---------------------------------------------------------------------------
// Pure logic (testable in Node)
// ---------------------------------------------------------------------------

export interface AppleTransactionPayload {
  productId?: string;
  originalTransactionId?: string;
  expiresDate?: number; // ms since epoch
  revocationDate?: number; // ms since epoch
  type?: string;
}

export interface AppleEvaluation {
  valid: boolean; // decoded productId matches the claimed product
  active: boolean; // not expired and not revoked
  productId?: string;
  originalTransactionId?: string;
}

/** Decode the payload (middle) segment of a JWS into JSON. No signature check. */
export function decodeJwsPayload(jws: string): Record<string, unknown> {
  const segment = jws.split('.')[1] ?? '';
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  // atob exists in Deno and modern Node; Buffer fallback for Node test env.
  const json =
    typeof atob === 'function'
      ? atob(normalized)
      : Buffer.from(normalized, 'base64').toString('binary');
  return JSON.parse(json);
}

/** A transaction is active if not revoked and (no expiry OR expiry in future). */
export function isTransactionActive(
  payload: AppleTransactionPayload,
  nowMs: number = Date.now(),
): boolean {
  if (payload.revocationDate && payload.revocationDate <= nowMs) return false;
  if (payload.expiresDate && payload.expiresDate <= nowMs) return false;
  return true;
}

/** Decode + check the product matches + compute active state, all pure. */
export function evaluateAppleTransaction(
  jws: string,
  claimedProductId: string,
  nowMs: number = Date.now(),
): AppleEvaluation {
  const payload = decodeJwsPayload(jws) as AppleTransactionPayload;
  const valid = payload.productId === claimedProductId;
  return {
    valid,
    active: valid && isTransactionActive(payload, nowMs),
    productId: payload.productId,
    originalTransactionId: payload.originalTransactionId,
  };
}

// ---------------------------------------------------------------------------
// Runtime (ES256 signing + App Store Server API). Uses Web Crypto (Deno/Node20+).
// ---------------------------------------------------------------------------

const APPLE_PROD = 'https://api.storekit.itunes.apple.com';
const APPLE_SANDBOX = 'https://api.storekit-sandbox.itunes.apple.com';

function base64UrlEncode(input: string | ArrayBuffer): string {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : new Uint8Array(input);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToPkcs8(privateKey: string): ArrayBuffer {
  const normalized = privateKey
    .replace(/\\n/g, '\n')
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function getEnv(name: string): string {
  // Deno runtime; guarded so this file can be imported in Node tests too.
  const denoEnv = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno;
  const value = denoEnv?.env.get(name);
  if (!value) throw new Error(`Missing required env: ${name}`);
  return value;
}

/** Build an ES256-signed JWT for App Store Server API auth. */
export async function signAppleJwt(): Promise<string> {
  const keyId = getEnv('APPLE_IAP_KEY_ID');
  const issuer = getEnv('APPLE_IAP_ISSUER_ID');
  const bundleId = getEnv('APPLE_IAP_BUNDLE_ID');
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = {
    iss: issuer,
    iat: now,
    exp: now + 1800,
    aud: 'appstoreconnect-v1',
    bid: bundleId,
  };
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
    JSON.stringify(payload),
  )}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(getEnv('APPLE_IAP_PRIVATE_KEY')),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

/**
 * Look up a transaction by id in Apple's App Store Server API and return the
 * decoded, evaluated result. Tries the given environment's endpoint.
 */
export async function getAppleTransaction(
  transactionId: string,
  claimedProductId: string,
  environment: 'sandbox' | 'production',
): Promise<AppleEvaluation> {
  const base = environment === 'production' ? APPLE_PROD : APPLE_SANDBOX;
  const jwt = await signAppleJwt();
  const res = await fetch(`${base}/inApps/v1/transactions/${transactionId}`, {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (!res.ok) {
    throw new Error(`Apple transaction lookup failed: ${res.status}`);
  }
  const { signedTransactionInfo } = await res.json();
  if (!signedTransactionInfo) {
    throw new Error('Apple response missing signedTransactionInfo');
  }
  return evaluateAppleTransaction(signedTransactionInfo, claimedProductId);
}
