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
