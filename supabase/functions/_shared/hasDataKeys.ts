// Several HasData accounts can share the load: each has its own credit
// balance and a concurrency limit. Keys are tried in order; a key that is out
// of credits, blocked, busy or failing hands the request to the next one.

/** Read keys from HASDATA_API_KEYS (comma-separated) and HASDATA_API_KEY, deduped, in order. */
export function parseHasDataKeys(...values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const value of values) {
    for (const key of String(value ?? '').split(',').map((part) => part.trim()).filter(Boolean)) {
      if (!seen.has(key)) { seen.add(key); keys.push(key); }
    }
  }
  return keys;
}

/**
 * Whether a failed response should be retried with the next key. Auth and
 * credit problems (401/402/403), the concurrency limit (429), timeouts
 * (status 0) and server errors all can succeed on another account. A
 * validation error (400/404/422) would fail the same way everywhere.
 */
export function shouldTryNextKey(status: number): boolean {
  return status === 0 || status === 401 || status === 402 || status === 403 || status === 429 || status >= 500;
}
