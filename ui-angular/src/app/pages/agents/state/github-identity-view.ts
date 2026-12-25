import { DestroyRef, inject } from "@angular/core";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { createGitHubIdentity } from "@ui/features/github-connections/github-identity.ts";
import { createPendingValue } from "./pending-value";

export function createGitHubIdentityView(deps: Parameters<typeof createGitHubIdentity>[0] = {}) {
  const owner = createGitHubIdentity(deps);
  const projection = projectOwner(owner, (source) => source.read());
  const saving = createPendingValue(() => false);
  let previous: Promise<void> | undefined;
  const observe = () => {
    const completion = owner.read().mutationCompletion;
    if (completion && completion !== previous) {
      void Promise.resolve().then(() => {
        if (owner.read().mutationCompletion === completion) {
          const settle = saving.show(true);
          void completion.then(settle, settle);
        }
      });
    }
    previous = completion;
  };
  const stop = owner.subscribe(observe);
  observe();
  inject(DestroyRef).onDestroy(() => {
    stop();
    owner.dispose();
  });
  return { ...owner, read: projection.read, saving: saving.value };
}

export type GitHubIdentityView = ReturnType<typeof createGitHubIdentityView>;
