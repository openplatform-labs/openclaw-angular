type Visit = Pick<NavigationHistoryEntry, "key">;

/**
 * What a page keeps for an entry of the browser's history, to show it as it was left when the user
 * goes back:
 *
 *     const positions = new VisitMemory<Position>(); // one for the module
 *     positions.set(navigation.currentEntry, position);
 *
 * The router replaces the entry on each Back. Its object and its `id` are new then, and only its
 * `key` stays, so a WeakMap of entries (as in ui/src) finds nothing.
 */
export class VisitMemory<T> {
  private readonly visits = new Map<string, T>();

  get(visit: Visit | null | undefined): T | undefined {
    return visit ? this.visits.get(visit.key) : undefined;
  }

  set(visit: Visit, value: T): void {
    this.forgetGone();
    this.visits.set(visit.key, value);
  }

  delete(visit: Visit): void {
    this.visits.delete(visit.key);
  }

  /** Entries that nobody can return to: those ahead, after the user went back and elsewhere. */
  private forgetGone(): void {
    const entries = (globalThis.navigation as Partial<Navigation> | undefined)?.entries?.();
    if (!entries) return;
    const keys = new Set(entries.map(({ key }) => key));
    for (const key of this.visits.keys()) {
      if (!keys.has(key)) this.visits.delete(key);
    }
  }
}
