/** Test support only. A ui/src capability that publishes changes of its own state in place. */
export function createStore<T extends object>(members: T) {
  const listeners = new Set<() => void>();
  return {
    listeners,
    store: {
      ...members,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    publish() {
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}
