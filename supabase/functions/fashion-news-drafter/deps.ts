// Database helpers for the drafter that carry business rules worth testing in isolation.

type DeleteQuery = {
  delete: () => DeleteQuery;
  is: (column: string, value: null) => DeleteQuery;
  eq: (column: string, value: string) => DeleteQuery;
  lt: (column: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
};

/** Deletes automatic drafts created before `before`. Hand-written drafts (origin null) are never touched. */
export async function deleteExpiredAutoDrafts(db: { from: (table: string) => unknown }, before: string): Promise<void> {
  const query = db.from('fashion_articles') as DeleteQuery;
  const { error } = await query.delete().is('published_at', null).eq('origin', 'auto').lt('created_at', before);
  if (error) throw new Error(error.message);
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Sends the "stories ready" push to editor devices. Returns delivery errors (empty when all accepted). */
export async function sendEditorPush(fetchFn: FetchLike, tokens: string[], count: number): Promise<string[]> {
  const body = count === 1 ? '1 new fashion story ready to review' : `${count} new fashion stories ready to review`;
  const response = await fetchFn('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(tokens.map(to => ({ to, title: 'New fashion stories', body, data: { fashionDrafts: true } }))),
  });
  if (!response.ok) return [`HTTP ${response.status}`];
  const result = await response.json() as { data?: { status?: string; details?: { error?: string }; message?: string }[] };
  return (result.data ?? [])
    .filter(ticket => ticket.status !== 'ok')
    .map(ticket => ticket.details?.error ?? ticket.message ?? 'unknown');
}

const decodeAttr = (value: string) => value
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
  .replace(/&amp;/g, '&');

/** The page's share photo (og:image, else twitter:image), https only. Reads only the <head>. */
export function ogImage(html: string): string | null {
  const headEnd = html.search(/<\/head>/i);
  const head = html.slice(0, headEnd >= 0 ? headEnd : 1_500_000);
  for (const key of ['og:image', 'og:image:url', 'twitter:image']) {
    for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
      const name = /\b(?:property|name)=["']([^"']+)["']/i.exec(tag)?.[1];
      if (name?.toLowerCase() !== key) continue;
      const raw = /\bcontent=["']([^"']+)["']/i.exec(tag)?.[1];
      const content = raw ? decodeAttr(raw).trim() : undefined;
      if (content?.startsWith('https://')) return content;
      if (content) return null;
    }
  }
  return null;
}
