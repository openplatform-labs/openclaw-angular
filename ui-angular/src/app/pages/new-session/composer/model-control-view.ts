import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type {
  NewSessionModelControl,
  NewSessionModelRenderOptions,
} from "@ui/pages/new-session/model-control.ts";
import { createReadState, type ReadState } from "../places/read-state";

/** Input of the shared model picker, as ChatModelControls of ui/src takes it. */
export type ModelControls = ReturnType<NewSessionModelControl["renderProps"]>;

export type NewSessionModelControlView = {
  readonly controls: Signal<ModelControls>;
  /** The agent's own model and effort are not known yet: the buttons show a placeholder. */
  readonly initialDefaultsPending: Signal<boolean>;
  /** Discovery of models for the selected account. A failed one keeps the list that is shown. */
  readonly catalogRead: Signal<ReadState<unknown>["kind"]>;
};

/** The model and effort buttons of a draft. Call it in an injection context. */
export function createNewSessionModelControlView(
  read: () => NewSessionModelRenderOptions & {
    readonly control: NewSessionModelControl;
    /** The command palette leaves the effort out. */
    readonly showEffort?: boolean;
  },
): NewSessionModelControlView {
  const options = computed(read);
  const control = computed(() => options().control);
  const context = computed(() => options().context);
  const revision = signal(0);
  const changed = () => untracked(() => revision.update((count) => count + 1));

  effect((onCleanup) => {
    const app = context();
    const owners = app ? [control(), app.gateway, app.agents, app.config] : [control()];
    const stops = untracked(() => owners.map((owner) => owner.subscribe(changed)));
    if (app) {
      const readDefaults = () => Object.entries(app.sessions.state.result?.defaults ?? {});
      let defaults = readDefaults();
      stops.push(
        app.sessions.subscribe(() => {
          const next = readDefaults();
          const same =
            next.length === defaults.length &&
            next.every(
              ([key, value], index) =>
                key === defaults[index]?.[0] && value === defaults[index]?.[1],
            );
          defaults = next;
          if (!same) {
            changed();
          }
        }),
      );
    }
    onCleanup(() => {
      for (const stop of stops) {
        stop();
      }
    });
    // They may have changed since they were read.
    changed();
  });

  const controls = computed(() => {
    revision();
    const { agent, agentId, sending } = options();
    return control().renderProps({ agent, agentId, context: context(), sending });
  });
  const catalogRead = createReadState(() => {
    revision();
    return control().metadataRead;
  });

  return {
    controls,
    initialDefaultsPending: computed(() => {
      const { connected, modelCatalogState } = controls();
      if (options().showEffort === false || !connected) {
        return false;
      }
      const roster = context()?.agents.state;
      return Boolean(
        (roster?.agentsLoading && !roster.agentsList) ||
        (options().agent &&
          !modelCatalogState.hasSnapshot &&
          !modelCatalogState.retired &&
          (modelCatalogState.status === "idle" || modelCatalogState.status === "loading")),
      );
    }),
    catalogRead: computed(() => catalogRead().kind),
  };
}
