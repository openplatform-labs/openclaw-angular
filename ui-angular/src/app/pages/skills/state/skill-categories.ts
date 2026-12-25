import { computed, effect, signal, untracked } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { loadSkillCategories, type SkillCategoryDirectory } from "@ui/lib/skills/clawhub-search.ts";

const NONE: SkillCategoryDirectory = { categories: [] };

/** The ClawHub categories of one connection. Call it in an injection context. */
export function createSkillCategories(source: {
  /** Null where the gateway has no categories, or access does not permit reading them. */
  client: () => GatewayBrowserClient | null;
  epoch: () => number;
}) {
  const client = computed(source.client);
  const epoch = computed(source.epoch);
  const attempt = signal(0);
  const loaded = signal<{
    client: GatewayBrowserClient;
    epoch: number;
    directory: SkillCategoryDirectory;
  } | null>(null);
  effect((onCleanup) => {
    const scope = { client: client(), epoch: epoch() };
    attempt();
    const { client: reader } = scope;
    if (!reader) {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    void untracked(() => loadSkillCategories(reader)).then((directory) => {
      if (active) {
        loaded.set({ client: reader, epoch: scope.epoch, directory });
      }
    });
  });
  return {
    /** Null until the first answer. A failure is in `error`, and stays while retrying. */
    directory: computed(() => {
      const reader = client();
      const result = loaded();
      return !reader
        ? NONE
        : result?.client === reader && result.epoch === epoch()
          ? result.directory
          : null;
    }),
    retry: (): void => attempt.update((count) => count + 1),
  };
}
