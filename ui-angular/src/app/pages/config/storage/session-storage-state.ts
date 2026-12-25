import { computed, effect, signal, untracked } from "@angular/core";
import {
  DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS,
  isGatewayProtocolResponseError,
} from "@openclaw/gateway-client/browser";
import type { SessionsStorageStatusResult } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { createSettingsStatus } from "../../../core/adapters/settings-status";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { createConfigFormAccess } from "./config-form-access";

registerEnglishCatalog(registerSettingsEnglish);

export const DEFAULT_ARCHIVE_DAYS = 30;
const PROGRESS_POLL_MS = 2_000;
const COLD_STORAGE_PATH = ["session", "maintenance", "coldStorage"];

export type StorageStatus = SessionsStorageStatusResult;

export function externalizedArchives(count: number): string {
  return count > 0 ? t("configView.sessionStorage.externalized", { count: String(count) }) : "";
}

function coldStorageOf(session: unknown): Record<string, unknown> | null {
  return asNullableRecord(
    asNullableRecord(asNullableRecord(session)?.["maintenance"])?.["coldStorage"],
  );
}

/** Session storage: how much there is, the policy for old chats, and one batch of work on demand. */
export function createSessionStorage(
  { gateway, runtimeConfig }: Pick<ApplicationContext, "gateway" | "runtimeConfig">,
  mutationDisabled: () => boolean,
) {
  const read = createSettingsStatus<StorageStatus>({
    method: "sessions.storage.status",
    access: hasOperatorAdminAccess,
    configHash: "appliedConfigHash",
  });
  const form = createConfigFormAccess({ gateway, runtimeConfig });
  const session = form.section("session");
  const policy = computed(() => {
    const cold = coldStorageOf(session());
    const afterDays = cold?.["afterDays"];
    return {
      enabled: cold?.["enabled"] !== false,
      afterDays: typeof afterDays === "number" ? afterDays : undefined,
    };
  });
  const days = computed(() => String(policy().afterDays ?? DEFAULT_ARCHIVE_DAYS));

  const pending = computed(() => read.status().pending);
  const failure = computed(() => read.status().failure, { equal: Object.is });
  const denied = computed(() => read.status().phase === "denied");
  const available = computed(() => read.page.connected() && !denied());
  /** Also without a connection, as it was last read. */
  const status = computed(() => (failure() === null ? read.data() : undefined));

  /** What someone typed as days, until it is saved. */
  const daysDraft = signal<string | null>(null);
  const outcome = signal<string | null>(null);
  const submission = signal<AbortController | null>(null);
  /** A batch runs in the background, and someone here waits for its result. */
  let following = false;
  const polling = signal(false);
  createVisiblePoll(PROGRESS_POLL_MS, () => void read.refresh(), { enabled: polling });

  function observe({ maintenance }: StorageStatus): void {
    polling.set(maintenance.running);
    if (maintenance.running) {
      following = true;
    } else if (following) {
      following = false;
      const completed = [
        t("configView.sessionStorage.runCompleted", {
          count: String(maintenance.archivedTranscripts),
        }),
        externalizedArchives(maintenance.externalizedTranscripts),
      ];
      outcome.set(maintenance.lastError ? null : completed.filter(Boolean).join(" "));
    }
  }
  effect(() => {
    const answer = status();
    if (answer) untracked(() => observe(answer));
  });
  effect(() => {
    if (failure() === null) return;
    polling.set(false);
    outcome.set(null);
  });

  function retireRequests(): void {
    polling.set(false);
    untracked(submission)?.abort();
    submission.set(null);
  }
  function retireAll(): void {
    retireRequests();
    following = false;
    daysDraft.set(null);
    outcome.set(null);
  }
  const connection = createGatewayPage({
    gateway: () => gateway,
    onIdentityChange: retireAll,
    invalidateRequests: retireRequests,
  });
  effect(() => {
    if (denied()) untracked(retireAll);
  });

  const disabled = computed(
    () => mutationDisabled() || submission() !== null || !available() || form.locked(),
  );
  const canRun = computed(() => {
    const { configFormDirty, configNeedsApply, configSnapshot } = form.state();
    const saved = coldStorageOf(asNullableRecord(configSnapshot?.config)?.["session"]);
    return (
      !disabled() &&
      daysDraft() === null &&
      !configFormDirty &&
      !configNeedsApply &&
      typeof configSnapshot?.appliedConfigHash === "string" &&
      saved?.["enabled"] !== false &&
      !pending() &&
      read.current() &&
      status()?.maintenance.running === false
    );
  });

  async function run(): Promise<void> {
    const scope = connection.capture();
    if (!canRun() || !scope) return;
    const operation = new AbortController();
    const isCurrent = () => submission() === operation && connection.isCurrent(scope);
    submission.set(operation);
    outcome.set(null);
    try {
      const response = await scope.client.request<StorageStatus>(
        "sessions.storage.run",
        {},
        { signal: operation.signal, timeoutMs: DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS },
      );
      if (!isCurrent()) return;
      following = true;
      outcome.set(response.maintenance.running ? t("configView.sessionStorage.runStarted") : null);
      observe(response);
      void read.load();
    } catch (error) {
      if (!isCurrent()) return;
      const message = formatUiError(error);
      if (isGatewayProtocolResponseError(error)) {
        if (message && message !== status()?.maintenance.lastError) {
          showToast({ severity: "error", message });
        }
      } else {
        // The batch may have started all the same.
        const hint = t("configView.sessionStorage.refreshAfterError");
        showToast({
          severity: "error",
          message: message || hint,
          description: message ? hint : undefined,
        });
        void read.load();
      }
    } finally {
      if (submission() === operation) submission.set(null);
    }
  }

  return {
    status,
    pending,
    available,
    /** Why there is nothing to see, or null while the answer is on its way. */
    missing: computed(() => {
      if (status()) return null;
      if (!available()) {
        const reason = read.page.connected() ? "adminRequired" : "disconnected";
        return { failed: false, message: t(`configView.sessionStorage.${reason}`) };
      }
      return failure() === null || read.status().awaitingGateway
        ? null
        : {
            failed: true,
            message: `${formatUiError(failure())} ${t("configView.sessionStorage.refreshAfterError")}`,
          };
    }),
    refresh: () => void read.refresh(),

    disabled,
    policy,
    setEnabled(enabled: boolean): void {
      if (!disabled()) runtimeConfig.patchForm([...COLD_STORAGE_PATH, "enabled"], enabled);
    },
    days,
    daysDraft: daysDraft.asReadonly(),
    editDays: (text: string) => daysDraft.set(text),
    /** `value` is a number that the browser accepted. */
    saveDays(value: () => number | null): void {
      if (daysDraft() === null || disabled()) return;
      const next = value();
      if (next === null) return;
      runtimeConfig.patchForm([...COLD_STORAGE_PATH, "afterDays"], next);
      daysDraft.set(null);
    },
    /** Lets the days follow the configuration again when the text says the same. */
    settleDays(): void {
      if (daysDraft() === days()) daysDraft.set(null);
    },
    useDefaultDays(): void {
      daysDraft.set(null);
      runtimeConfig.removeFormValue([...COLD_STORAGE_PATH, "afterDays"]);
    },

    canRun,
    running: computed(() => submission() !== null || status()?.maintenance.running === true),
    outcome: computed(() => (submission() === null ? outcome() : null)),
    run: () => void run(),
  };
}
