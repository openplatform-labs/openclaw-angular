import { computed, DestroyRef, effect, signal, untracked } from "@angular/core";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { CloudWorkerConfigSave } from "@ui/pages/cloud-workers/cloud-worker-config-save.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";

export type CloudWorkerSaveOptions = Omit<
  Parameters<CloudWorkerConfigSave["save"]>[2],
  "canDispatch" | "canPresent"
>;

export type CloudWorkerConfigState = ReturnType<typeof createCloudWorkerConfig>;

/**
 * Reads and saves the cloudWorkers configuration for one settings section. `reset` drops the
 * section's drafts: another account, or admin access was lost. Replaces use-cloud-worker-config.ts.
 */
export function createCloudWorkerConfig(options: AdapterOptions & { reset: () => void }) {
  const injector = adapterInjector(createCloudWorkerConfig, options);
  const gateway = injector.get(APPLICATION_GATEWAY);
  const { runtimeConfig } = injector.get(APPLICATION_RUNTIME);
  const navigation = injector.get(NavigationService);
  const destroyRef = injector.get(DestroyRef);

  const runtime = storeSignal(runtimeConfig, () => ({ ...runtimeConfig.state }), { destroyRef });
  const saveState = signal<CloudWorkerConfigSave["state"]>({
    busy: false,
    error: null,
    notice: null,
  });
  const save = new CloudWorkerConfigSave(() => saveState.set({ ...save.state }));
  let lifetime = Promise.withResolvers<void>();
  const retirePresentation = () => {
    lifetime.resolve();
    lifetime = Promise.withResolvers<void>();
  };
  const reset = () => {
    save.dismissRefusals();
    options.reset();
  };

  const clear = () => {
    page.invalidate();
    retirePresentation();
    save.update({ busy: false, error: null, notice: null });
    reset();
  };

  const page = createGatewayPage({
    injector,
    onIdentityChange: () => {
      save.update({ error: null, notice: null });
      reset();
    },
    onSnapshot: () => {
      if (page.connected() && !canPatch()) {
        clear();
      }
    },
    invalidateRequests: () => {
      retirePresentation();
      save.update({ busy: false });
    },
  });
  const canPatch = computed(() =>
    canCallGatewayMethod(page.snapshot() ?? gateway.snapshot, "config.patch", "operator.admin"),
  );
  const busy = computed(() => saveState().busy);
  const editable = computed(
    () =>
      canPatch() && Boolean(runtime().configSnapshot?.hash) && !runtime().configSaving && !busy(),
  );

  // A save that outlives its page visit must not report on the next one.
  let visited = false;
  effect(
    () => {
      navigation.location();
      if (visited) {
        untracked(retirePresentation);
      }
      visited = true;
    },
    { injector },
  );
  destroyRef.onDestroy(() => {
    lifetime.resolve();
    save.dismissRefusals();
  });

  return {
    page,
    runtime,
    canPatch,
    busy,
    editable,
    saveError: computed(() => saveState().error),
    saveNotice: computed(() => saveState().notice),
    loading: computed(() => runtime().configLoading),
    /** The configuration to edit, null until it is loaded. */
    config: computed(() => resolveEditableSnapshotConfig(runtime().configSnapshot)),
    ensureLoaded: () => runtimeConfig.ensureLoaded(),
    refresh: () => runtimeConfig.refresh(),
    update: (patch: Parameters<CloudWorkerConfigSave["update"]>[0]) => save.update(patch),
    dismissRefusal: (key: string) => save.dismissRefusal(key),
    dismissRefusals: () => save.dismissRefusals(),
    /** Drops drafts and messages and lets go of a running save, for another subject. */
    clear,
    /** True when saved. False when refused, failed or retired; `saveError` tells which. */
    async save(saveOptions: CloudWorkerSaveOptions): Promise<boolean> {
      const scope = page.capture();
      if (!scope || !editable()) {
        return false;
      }
      const isCurrent = () => page.isCurrent(scope);
      const presentation = lifetime;
      const pending = save.save(runtimeConfig, isCurrent, {
        ...saveOptions,
        canPresent: () => presentation === lifetime,
        canDispatch: () => isCurrent() && untracked(canPatch),
      });
      return Promise.race([pending, presentation.promise.then(() => false)]);
    },
  };
}
