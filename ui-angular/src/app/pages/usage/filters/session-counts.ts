import type { UsagePageStore } from "../state/usage-page.store";

type Counted = Pick<UsagePageStore, "result" | "sessionPage" | "sessions">;

/** Every session of the range, whatever the query says. */
export function totalSessions(store: Counted): number {
  const result = store.result();
  return (
    result?.overview?.unfilteredSessionCount ??
    result?.aggregates.sessionCount ??
    store.sessions().length
  );
}

/** The sessions that match the query, on all pages. */
export function matchedSessions(store: Counted): number {
  return store.sessionPage()?.total ?? store.result()?.overview?.total ?? store.sessions().length;
}
