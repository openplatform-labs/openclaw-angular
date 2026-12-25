import { computed, signal, untracked } from "@angular/core";
import type { BackupStatusResult, StorageLocationsProbeResult } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { createSettingsStatus } from "../../../core/adapters/settings-status";
import { storeSignal } from "../../../core/state/store-signal";

registerEnglishCatalog(registerSettingsEnglish);

type Probe =
  | { readonly request: AbortController }
  | { readonly hash: string | null | undefined; readonly result: StorageLocationsProbeResult };

/** The backups of the gateway, and checks of the places where they are stored. */
export function createBackups({
  gateway,
  runtimeConfig,
}: Pick<ApplicationContext, "gateway" | "runtimeConfig">) {
  const read = createSettingsStatus<BackupStatusResult>({
    method: "backup.status",
    access: hasOperatorReadAccess,
    configHash: "hash",
  });
  const hash = storeSignal(runtimeConfig, () => runtimeConfig.state.configSnapshot?.hash);
  const failure = computed(() => read.status().failure);
  const available = computed(() => read.page.connected() && read.status().phase !== "denied");
  const status = computed(() => (failure() === null ? read.data() : undefined));

  const probes = signal<ReadonlyMap<string, Probe>>(new Map());
  const setProbe = (name: string, probe: Probe) =>
    probes.update((present) => new Map(present).set(name, probe));
  const connection = createGatewayPage({
    gateway: () => gateway,
    invalidateRequests: () => {
      for (const probe of untracked(probes).values()) {
        if ("request" in probe) probe.request.abort();
      }
      probes.set(new Map());
    },
  });

  return {
    status,
    available,
    pending: computed(() => read.status().pending),
    /** Why there is nothing to see. */
    missing: computed(() => {
      if (status()) return null;
      if (!available()) {
        const reason = read.page.connected() ? "readAccessRequired" : "disconnected";
        return { failed: false, message: t(`configView.backups.${reason}`) };
      }
      return failure() === null || read.status().awaitingGateway
        ? { failed: false, message: t("configView.backups.loading") }
        : { failed: true, message: formatUiError(failure()) };
    }),
    refresh: () => void read.refresh(),
    probing: (name: string): boolean => {
      const probe = probes().get(name);
      return probe !== undefined && "request" in probe;
    },
    /** What the last check found, unless the configuration has changed since. */
    probed: (name: string): StorageLocationsProbeResult | undefined => {
      const probe = probes().get(name);
      return probe && "result" in probe && probe.hash === hash() ? probe.result : undefined;
    },
    async probe(name: string): Promise<void> {
      const scope = connection.capture();
      const present = probes().get(name);
      if (!scope || !available() || (present && "request" in present)) return;
      const request = new AbortController();
      const probe: Probe = { request };
      const probedHash = hash();
      setProbe(name, probe);
      const result = await scope.client
        .request<StorageLocationsProbeResult>(
          "storage.locations.probe",
          { name },
          { signal: request.signal },
        )
        .catch((error: unknown): StorageLocationsProbeResult => ({
          state: "error",
          message: formatUiError(error),
        }));
      if (probes().get(name) === probe && connection.isCurrent(scope)) {
        setProbe(name, { hash: probedHash, result });
      }
    },
  };
}
