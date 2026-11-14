/**
 * Guards async results against a sheet that closed (or unmounted) while they
 * ran: runs started before `invalidate()` are stale and must be dropped.
 */
export function createRunGuard() {
  let generation = 0;
  return {
    /** Token for a run starting now. */
    start: () => generation,
    isCurrent: (token: number) => token === generation,
    invalidate: () => {
      generation += 1;
    },
  };
}

export type RunGuard = ReturnType<typeof createRunGuard>;
