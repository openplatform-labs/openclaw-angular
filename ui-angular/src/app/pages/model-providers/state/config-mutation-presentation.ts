import { computed, signal, type Signal, type WritableSignal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ModelDefaultsSaveField } from "@ui/pages/model-providers/config-mutation.ts";
import type { ModelProvidersData } from "@ui/pages/model-providers/load.ts";
import { showProfileActionError } from "./profile-presentation";

type ModelProviderMutationScope = {
  client: GatewayBrowserClient | null;
  connectionEpoch: number;
  agentId: string;
  agentEpoch: number;
};

type DefaultsSave = { field: ModelDefaultsSaveField; retired: Promise<void> };

/** Progress of saves for one connection and agent. A new scope starts empty. */
type ScopePresentation = {
  owner: ModelProviderMutationScope;
  defaultsSaving: WritableSignal<DefaultsSave | null>;
  defaultsSaved: WritableSignal<boolean>;
  logouts: WritableSignal<readonly { cardId: string }[]>;
};

export function createModelProviderMutationPresentation(deps: {
  readScope: () => ModelProviderMutationScope;
  isCurrent: (scope: ModelProviderMutationScope) => boolean;
  readAuthStatus: () => ModelProvidersData["authStatus"];
  readConfigObject: () => Record<string, unknown> | null;
}) {
  const lifetime = signal(Promise.withResolvers<void>());
  const scope = computed(deps.readScope, {
    equal: (previous, next) =>
      previous.client === next.client &&
      previous.connectionEpoch === next.connectionEpoch &&
      previous.agentId === next.agentId &&
      previous.agentEpoch === next.agentEpoch,
  });
  const authStatus: Signal<ModelProvidersData["authStatus"]> = computed(deps.readAuthStatus);
  const configObject: Signal<Record<string, unknown> | null> = computed(deps.readConfigObject);
  const presentation = computed<ScopePresentation>(() => ({
    owner: scope(),
    defaultsSaving: signal<DefaultsSave | null>(null),
    defaultsSaved: signal(false),
    logouts: signal<readonly { cardId: string }[]>([]),
  }));
  const logoutSaving = computed<Record<string, boolean>>(() =>
    Object.fromEntries(
      presentation()
        .logouts()
        .map(({ cardId }) => [cardId, true]),
    ),
  );
  const isCurrent = (view: ScopePresentation, retired: Promise<void>) =>
    deps.isCurrent(view.owner) && retired === lifetime().promise;
  const currentDefaultsSave = () => {
    const view = presentation();
    const saving = view.defaultsSaving();
    return saving && isCurrent(view, saving.retired) ? saving : null;
  };

  return {
    async logoutStarted(receipt: { cardId: string; completion: Promise<void> }): Promise<void> {
      const view = presentation();
      const retired = lifetime().promise;
      const entry = { cardId: receipt.cardId };
      if (isCurrent(view, retired)) {
        view.logouts.update((entries) => [...entries, entry]);
      }
      try {
        await Promise.race([receipt.completion, retired]);
      } catch (error) {
        if (isCurrent(view, retired)) {
          showProfileActionError(error);
        }
      } finally {
        view.logouts.update((entries) => entries.filter((candidate) => candidate !== entry));
      }
    },
    logoutSaving,
    authStatus,
    configObject,
    /** Ends the progress shown for running saves. Their results are ignored. */
    retire(): void {
      presentation().defaultsSaving.set(null);
      lifetime().resolve();
      lifetime.set(Promise.withResolvers<void>());
    },
    async run<T>(
      kind: "apiKey" | ModelDefaultsSaveField,
      operation: (onAdmitted: () => void) => Promise<T>,
      reportError: (error: unknown) => void,
    ): Promise<T | undefined> {
      const view = presentation();
      const retired = lifetime().promise;
      const defaultsSave = kind === "apiKey" ? null : { field: kind, retired };
      try {
        const result = await operation(() => {
          if (defaultsSave && isCurrent(view, retired)) {
            view.defaultsSaving.set(defaultsSave);
            view.defaultsSaved.set(false);
          }
        });
        if (defaultsSave && isCurrent(view, retired) && view.defaultsSaving() === defaultsSave) {
          view.defaultsSaved.set(result === true);
        }
        return result;
      } catch (error) {
        if (isCurrent(view, retired)) {
          reportError(error);
        }
        return undefined;
      } finally {
        if (defaultsSave && isCurrent(view, retired) && view.defaultsSaving() === defaultsSave) {
          view.defaultsSaving.set(null);
        }
      }
    },
    defaultsSaving: () => currentDefaultsSave() !== null,
    defaultsSavingField: () => currentDefaultsSave()?.field ?? null,
    defaultsSaved: () => presentation().defaultsSaved(),
  };
}
