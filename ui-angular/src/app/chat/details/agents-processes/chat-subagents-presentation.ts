import { computed, signal, untracked, type Signal } from "@angular/core";
import type { SubagentsPanelData, SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import type { AdapterOptions } from "../../../core/adapters/owner-context";
import { createPanelRead, type PanelRead } from "./panel-read";

export type SubagentStopControl = {
  readonly stopping: Signal<boolean>;
  /** Fixes the run that will stop, before a question to the reader. */
  capture(): () => Promise<void>;
  stop(): Promise<void>;
};

export type SubagentsPresentation = PanelRead & {
  /** Another value means another session or connection. */
  readonly scope: Signal<unknown>;
  createStop(row: () => SubagentsPanelRow | undefined): SubagentStopControl;
};

/** Whether the subagents are being read or could not be, and a stop that shows at once. */
export function createSubagentsPresentation(
  source: () => SubagentsPanelData,
  options?: AdapterOptions,
): SubagentsPresentation {
  const scope = computed(
    () => {
      const owner = source();
      return { owner, retired: owner.retired };
    },
    { equal: (a, b) => a.owner === b.owner && a.retired === b.retired },
  );
  const isCurrent = (view: ReturnType<typeof scope>) =>
    untracked(() => source() === view.owner && source().retired === view.retired);
  const receipt = computed(
    () => {
      const { readResult, readError } = source();
      return { completion: readResult, failure: readError };
    },
    { equal: (a, b) => a.completion === b.completion && a.failure === b.failure },
  );
  const read = createPanelRead(
    scope,
    receipt,
    (view, { completion }) =>
      Promise.race([completion, view.retired]).then(() => {
        if (isCurrent(view) && view.owner.readError) {
          throw new Error(view.owner.readError);
        }
      }),
    options,
  );

  return {
    ...read,
    scope,
    createStop(row) {
      const presentation = computed(() => ({ ...scope(), saving: signal(false) }));
      const capture = () => {
        const view = untracked(presentation);
        const target = untracked(row);
        return async () => {
          if (!target || !isCurrent(view)) {
            return;
          }
          const admitted = view.owner.stop(target);
          view.saving.set(true);
          try {
            await Promise.race([admitted, view.retired]);
            if (isCurrent(view)) {
              read.refresh();
            }
          } catch (error) {
            if (isCurrent(view) && !view.owner.readError) {
              view.owner.reportStopError(error);
            }
          } finally {
            view.saving.set(false);
          }
        };
      };
      return {
        stopping: computed(() => presentation().saving() || Boolean(row()?.stopping)),
        capture,
        stop: () => capture()(),
      };
    },
  };
}
