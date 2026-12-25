import { computed } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { storeSignal } from "../../../core/state/store-signal";

/** The configuration as it is being edited, and whether the person may change it now. */
export function createConfigFormAccess({
  gateway,
  runtimeConfig,
}: Pick<ApplicationContext, "gateway" | "runtimeConfig">) {
  const admin = storeSignal(gateway, () =>
    hasOperatorAdminAccess(gateway.snapshot.hello?.auth ?? null),
  );
  const revision = storeSignal(runtimeConfig, () => ({
    state: runtimeConfig.state,
    canSet: runtimeConfig.canSet,
  }));
  /** An unsaved text of the whole configuration wins over changes from here. */
  const rawDraft = computed(() => {
    const { configFormMode, configFormDirty } = revision().state;
    return configFormMode === "raw" && configFormDirty;
  });
  return {
    admin,
    rawDraft,
    state: computed(() => revision().state, { equal: () => false }),
    section: (name: string) =>
      computed(() => {
        const { configForm, configSnapshot } = revision().state;
        return asNullableRecord(asNullableRecord(configForm ?? configSnapshot?.config)?.[name]);
      }),
    locked: computed(() => {
      const { state, canSet } = revision();
      return (
        !admin() ||
        !canSet ||
        !state.connected ||
        state.configLoading ||
        state.configSaving ||
        state.configApplying ||
        rawDraft()
      );
    }),
  };
}
