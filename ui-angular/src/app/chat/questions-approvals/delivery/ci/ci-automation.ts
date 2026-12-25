import { computed, signal, untracked, type Signal } from "@angular/core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { parseAgentSessionKeyParts } from "@openclaw/session-url-contract";
import type { CronJob, CronStatus } from "@ui/api/types.ts";
import { registerChatCiEnglish } from "@ui/i18n/locales/en-chat-ci.ts";
import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { isCronInventoryInvalidation } from "@ui/lib/cron/inventory-connection.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  CiAutomationOption,
  CiAutomationOptions,
  CiAutomationTarget,
} from "@ui/lib/session-pr-automation-spec.ts";
import {
  loadCiAutomationJobs,
  setCiAutomationEnabled,
  type CiAutomationJobs,
} from "@ui/lib/session-pr-automation.ts";
import { showToast } from "@ui/lib/toast.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import type { IconName } from "../../../../shared/ui/icons";
import { bindCiSource, type CiSource } from "./ci-source";

registerEnglishCatalog(registerChatCiEnglish);
registerEnglishCatalog(registerGitHubEnglish);

export type CiAutomationSource = CiSource & { readonly sessionId: Signal<string> };

const OPTIONS: readonly {
  option: CiAutomationOption;
  label: string;
  /** In the menu of a pull request. */
  menuLabel: string;
  description: string;
  icon: IconName;
}[] = [
  {
    option: "autoFix",
    label: "chat.pullRequests.automationAutoFix",
    menuLabel: "chat.pullRequests.automationAutoFix",
    description: "chat.pullRequests.automationAutoFixDescription",
    icon: "wrench",
  },
  {
    option: "autoMerge",
    label: "chat.pullRequests.automationAutoMerge",
    menuLabel: "chat.pullRequests.automationAutoMerge",
    description: "chat.pullRequests.automationAutoMergeDescription",
    icon: "gitMerge",
  },
  {
    option: "autoArchive",
    label: "chat.pullRequests.automationAutoArchive",
    menuLabel: "chat.pullRequests.automationAutoArchiveSession",
    description: "chat.pullRequests.automationAutoArchiveDescription",
    icon: "archive",
  },
];

export interface CiAutomationRow {
  readonly option: CiAutomationOption;
  readonly label: string;
  /** The menu shows this with the description, the icon and a switch. */
  readonly menuLabel: string;
  readonly description: string;
  readonly icon: IconName;
  readonly checked: boolean;
  /** The change was sent. The row cannot be changed again until the answer. */
  readonly saving: boolean;
  /** What stopped or blocks the automation. */
  readonly problems: readonly string[];
}

export interface CiAutomationView {
  readonly label: string;
  readonly rows: readonly CiAutomationRow[];
  /** The first read. The labels shimmer and `readingLabel` is announced. */
  readonly reading: boolean;
  readonly readingLabel: string | undefined;
  readonly disabled: boolean;
  /** Why nothing can be changed: no session identity, or not enough access. */
  readonly disabledReason: string | undefined;
  readonly schedulerWarning: string | undefined;
  readonly error:
    | { readonly message: string; readonly retryLabel: string; readonly retryDisabled: boolean }
    | undefined;
}

export interface CiAutomation {
  readonly view: Signal<CiAutomationView>;
  change(option: CiAutomationOption, enabled: boolean): void;
  /** Reads the settings again. It never repeats a change. */
  retry(): void;
}

function jobProblems(job: CronJob | undefined, option: CiAutomationOption): string[] {
  if (!job) {
    return [];
  }
  const { autoDisabled, lastError, triggerState } = job.state;
  const blocked = option === "autoFix" && isRecord(triggerState) ? triggerState["blocked"] : null;
  return [
    ...(autoDisabled
      ? [
          t(
            autoDisabled.reason === "schedule-errors"
              ? "chat.pullRequests.automationScheduleDisabled"
              : "chat.pullRequests.automationFailureDisabled",
            { count: String(autoDisabled.consecutiveErrors) },
          ),
        ]
      : []),
    ...(lastError ? [t("chat.pullRequests.automationLastError", { error: lastError })] : []),
    ...(typeof blocked === "string" && blocked ? [blocked] : []),
  ];
}

/**
 * The automations of one pull request in one session: fix the checks, merge, archive. The cron jobs
 * behind them are read while the panel is on screen, and after each change of the cron inventory.
 * A change shows at once; an answer that is lost asks for a new read and is never sent again.
 * Port of ui/src/pages/chat/components/chat-ci-automation-control.tsx and chat-ci-automation.tsx.
 */
export function createCiAutomation(source: CiAutomationSource): CiAutomation {
  const connection = createGatewayConnectionLifecycle({ client: null, phase: "stopped" });
  const snapshot = subscribableSignal(source.gateway, (gateway) => gateway.snapshot);
  const jobs = signal<CiAutomationJobs>({});
  /** The jobs were read on this connection, and no change since then was lost. */
  const inventoryReady = signal(false);
  const pending = signal<Partial<CiAutomationOptions>>({});
  const schedulerEnabled = signal<boolean | undefined>(undefined);
  const reading = signal<AbortController | undefined>(undefined);
  const readError = signal<string | undefined>(undefined);
  const saveError = signal<string | undefined>(undefined);
  let identity = "";
  let version = 0;
  let refreshPending = true;

  const automationTarget = (): CiAutomationTarget | null => {
    const pullRequest = source.pullRequest();
    const sessionKey = source.sessionKey();
    const sessionId = source.sessionId();
    const agentId = parseAgentSessionKeyParts(sessionKey)?.agentId;
    return pullRequest && agentId && sessionId.trim()
      ? {
          sessionKey,
          sessionId,
          agentId,
          owner: pullRequest.owner.toLowerCase(),
          repo: pullRequest.repo.toLowerCase(),
          number: pullRequest.number,
        }
      : null;
  };
  const mayCall = (
    current: ReturnType<typeof snapshot>,
    methods: readonly string[],
    scope: "operator.read" | "operator.admin",
  ) =>
    methods.every((method) =>
      canCallGatewayMethod(current, method, scope, { requireAdvertisement: false }),
    );
  const canRead = (current = source.gateway()?.snapshot) =>
    mayCall(current, ["cron.list", "cron.status"], "operator.read");
  const canManage = (current = source.gateway()?.snapshot) =>
    mayCall(current, ["cron.add", "cron.update"], "operator.admin");
  const saving = () => Object.keys(pending()).length > 0;

  const cancelRead = () => {
    const running = untracked(reading);
    if (running) {
      running.abort();
      reading.set(undefined);
      refreshPending = true;
    }
    readError.set(undefined);
  };
  const refreshSoon = () =>
    queueMicrotask(() => {
      if (refreshPending) {
        load();
      }
    });
  const invalidate = () => {
    refreshPending = true;
    refreshSoon();
  };
  const binding = bindCiSource(source, {
    kind: "automation",
    target: () => JSON.stringify([source.sessionKey(), source.sessionId(), automationTarget()]),
    session: () => [source.sessionKey(), source.sessionId()],
    transition(current, gateway) {
      const changed = connection.transition(current);
      const next = JSON.stringify([
        gateway?.connectionRevision ?? -1,
        current.client?.connectionGeneration ?? -1,
        ("hello" in current && current.hello?.auth) || null,
      ]);
      if (!changed && next === identity) {
        return false;
      }
      identity = next;
      connection.invalidate();
      return true;
    },
    reset() {
      version += 1;
      cancelRead();
      jobs.set({});
      inventoryReady.set(false);
      pending.set({});
      schedulerEnabled.set(undefined);
      saveError.set(undefined);
      refreshPending = true;
    },
    show: invalidate,
    hide() {
      cancelRead();
      refreshPending = true;
    },
    dispose() {
      version += 1;
      connection.dispose();
      untracked(reading)?.abort();
    },
    bind: (gateway) =>
      gateway.subscribeEvents((event) => {
        if (isCronInventoryInvalidation(event)) {
          invalidate();
        }
      }),
  });

  const capture = () => {
    const gateway = source.gateway();
    const scope = connection.capture();
    const target = automationTarget();
    const captured = version;
    const requested = JSON.stringify(target);
    return gateway && scope && target
      ? {
          client: scope.client,
          target,
          current: () =>
            binding.isActive() &&
            captured === version &&
            connection.isCurrent(scope) &&
            untracked(
              () =>
                source.gateway() === gateway && JSON.stringify(automationTarget()) === requested,
            ),
        }
      : null;
  };

  function load(): void {
    untracked(() => {
      if (!binding.isActive() || !binding.visible() || reading() || saving()) {
        return;
      }
      refreshPending = false;
      if (canRead()) {
        void read();
      }
    });
  }
  async function read(): Promise<void> {
    const owner = capture();
    if (!owner) {
      return;
    }
    const own = new AbortController();
    const current = () =>
      owner.current() && untracked(() => binding.visible() && reading() === own);
    readError.set(undefined);
    reading.set(own);
    try {
      const [loaded, status] = await Promise.all([
        loadCiAutomationJobs(owner.client, owner.target, own.signal),
        owner.client.request<CronStatus>("cron.status", {}, { signal: own.signal }),
      ]);
      if (current()) {
        jobs.set(loaded);
        inventoryReady.set(true);
        schedulerEnabled.set(status.enabled);
      }
    } catch (error) {
      if (current()) {
        inventoryReady.set(false);
        readError.set(formatUiError(error, t("chat.pullRequests.automationLoadFailed")));
      }
    } finally {
      if (untracked(reading) === own) {
        reading.set(undefined);
        refreshSoon();
      }
    }
  }

  async function save(
    owner: NonNullable<ReturnType<typeof capture>>,
    option: CiAutomationOption,
    enabled: boolean,
    job: CronJob | undefined,
  ): Promise<void> {
    try {
      const outcome = await setCiAutomationEnabled(
        owner.client,
        owner.target,
        option,
        enabled,
        job,
      );
      if (!owner.current()) {
        return;
      }
      if (outcome?.warning) {
        showToast({ severity: "warning", message: outcome.warning });
      }
      jobs.update((present) => ({ ...present, [option]: outcome?.job }));
    } catch (error) {
      if (owner.current()) {
        inventoryReady.set(false);
        const message = formatUiError(error, t("chat.pullRequests.automationSaveFailed"));
        saveError.update((present) => present ?? message);
      }
    } finally {
      if (owner.current()) {
        pending.update(({ [option]: _settled, ...others }) => others);
        refreshSoon();
      }
    }
  }

  return {
    view: computed((): CiAutomationView => {
      const current = snapshot() ?? undefined;
      const target = automationTarget();
      const readable = canRead(current);
      const disabledReason = !target
        ? t("chat.pullRequests.automationSessionRequired")
        : !readable
          ? t("chat.pullRequests.automationReadRequired")
          : !canManage(current)
            ? t("chat.pullRequests.automationAdminRequired")
            : undefined;
      const changes = pending();
      const present = jobs();
      const message = readError() ?? saveError();
      const first =
        message === undefined && !disabledReason && !inventoryReady() && reading() !== undefined;
      return {
        label: t("chat.pullRequests.automationLabel"),
        rows: OPTIONS.map(({ option, label, menuLabel, description, icon }) => ({
          option,
          label: t(label),
          menuLabel: t(menuLabel),
          description: t(description),
          icon,
          checked: changes[option] ?? present[option]?.enabled === true,
          saving: changes[option] !== undefined,
          problems: jobProblems(present[option], option),
        })),
        reading: first,
        readingLabel: first ? t("common.loading") : undefined,
        disabled: Boolean(disabledReason) || readError() !== undefined || !inventoryReady(),
        disabledReason,
        schedulerWarning:
          schedulerEnabled() === false
            ? t("chat.pullRequests.automationSchedulerDisabled")
            : undefined,
        error:
          message === undefined
            ? undefined
            : {
                message,
                retryLabel: t("chat.pullRequests.automationRetry"),
                retryDisabled: reading() !== undefined || saving() || !target || !readable,
              },
      };
    }),
    change(option, enabled) {
      untracked(() => {
        binding.sync();
        if (
          !binding.visible() ||
          !inventoryReady() ||
          pending()[option] !== undefined ||
          !canRead() ||
          !canManage()
        ) {
          return;
        }
        const owner = capture();
        if (!owner?.current()) {
          return;
        }
        const job = jobs()[option];
        cancelRead();
        saveError.set(undefined);
        pending.update((present) => ({ ...present, [option]: enabled }));
        void save(owner, option, enabled, job);
      });
    },
    retry() {
      saveError.set(undefined);
      refreshPending = true;
      load();
    },
  };
}
