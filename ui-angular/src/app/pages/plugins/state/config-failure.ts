import { computed } from "@angular/core";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { currentConfigRead } from "@ui/lib/config/config-state-model.ts";
import { createSettledRead } from "../../agents/state/settled-read";

type ReadOutcome = { ok: true } | { ok: false; error: string };

export type ConfigFailureInput = Pick<RuntimeConfigCapability, "schemaRead" | "state"> & {
  /** The configuration and the schema of this form are known. */
  hasSettings: boolean;
};

/**
 * The recorded configuration error, and whether a read or a write caused it: repeating a write to
 * recover from a failed read would send the draft. Call it in an injection context.
 */
export function createConfigFailure(input: () => ConfigFailureInput) {
  const view = computed(input, { equal: () => false });
  const config = createSettledRead<ReadOutcome>(() => currentConfigRead(view().state)?.settled);
  const schema = createSettledRead<ReadOutcome>(() => view().schemaRead);
  return computed((): { text: string; cause: "read" | "write" } | null => {
    const text = view().state.lastError;
    if (!text) {
      return null;
    }
    const readFailed = [config().value, schema().value].some(
      (outcome) => outcome?.ok === false && outcome.error === text,
    );
    return { text, cause: readFailed || !view().hasSettings ? "read" : "write" };
  });
}
