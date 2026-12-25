import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { copyToClipboard } from "@ui/lib/clipboard.ts";

export interface PullRequestCopy {
  readonly copying: Signal<boolean>;
  /** The link on screen could not be copied. */
  readonly failed: Signal<boolean>;
  copy(): Promise<void>;
  /** Forgets the attempt and its result. */
  retire(): void;
}

type Attempt = { readonly url: string; readonly failed: boolean };

/**
 * Copies the link of the pull request on screen. An answer that comes after another pull request
 * took its place, or after the menu closed, is ignored. Port of
 * ui/src/pages/chat/components/chat-pull-request-copy.ts.
 */
export function createPullRequestCopy(options: {
  url: () => string | undefined;
  presented: () => boolean;
  onCopied: () => void;
}): PullRequestCopy {
  const attempt = signal<Attempt | null>(null);
  const live = computed(() => {
    const own = attempt();
    return own && options.presented() && own.url === options.url() ? own : null;
  });
  const copying = computed(() => live()?.failed === false);
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
  });
  return {
    copying,
    failed: computed(() => live()?.failed === true),
    async copy() {
      const url = untracked(options.url);
      if (!url || destroyed || !untracked(options.presented) || untracked(copying)) {
        return;
      }
      const own: Attempt = { url, failed: false };
      attempt.set(own);
      const current = () => !destroyed && untracked(live) === own;
      let copied = false;
      try {
        copied = await copyToClipboard(url, current);
      } catch {
        // The same as a refused copy.
      }
      if (current()) {
        attempt.set(copied ? null : { url, failed: true });
        if (copied) {
          options.onCopied();
        }
      } else if (untracked(attempt) === own) {
        attempt.set(null);
      }
    },
    retire: () => attempt.set(null),
  };
}
