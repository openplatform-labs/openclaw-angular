let loadView: (() => Promise<unknown>) | undefined;

/** Called once by the chat routes with the lazy import of the Angular pending-session view. */
export function registerPendingSessionCreateView(load: () => Promise<unknown>): void {
  loadView = load;
}

/**
 * Substitute for ui/src/pages/chat/pending-session-create-lazy.ts. The route loaders only warm
 * the view's chunk through it; the page renders the component itself.
 */
export const PendingSessionCreate = {
  async preload(): Promise<void> {
    await loadView?.();
  },
};
