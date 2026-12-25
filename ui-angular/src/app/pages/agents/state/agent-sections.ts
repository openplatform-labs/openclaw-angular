import { computed, signal } from "@angular/core";
import type { ChannelAccountSnapshot, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveChannelExtras } from "@ui/lib/channels/index.ts";
import type { CronState } from "@ui/lib/cron/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { AgentCronRead } from "@ui/pages/agents/agent-cron-presenter.ts";
import type { AgentsPageView } from "./agents-page-state";
import { createPageWrites } from "./page-writes";

registerEnglishCatalog(registerSettingsEnglish);

export type AgentDefaultInput = Pick<
  AgentsPageView,
  "onSetDefault" | "presentationRetired" | "selectedAgentId"
> & {
  access: Pick<AgentsPageView["access"], "canUpdateConfig">;
  config: Pick<AgentsPageView["config"], "configSaving">;
  readData: () => Pick<ReturnType<AgentsPageView["readData"]>, "agentsList">;
};

/** Makes the selected agent the default one. */
export function createDefaultAgentAction(input: () => AgentDefaultInput) {
  const writes = createPageWrites(() => input().presentationRetired());
  const saving = computed(() => writes.pending() || input().config.configSaving);
  const defaultId = computed(() => {
    const { agentsList } = input().readData();
    return agentsList?.selectionRequired ? null : (agentsList?.defaultId ?? null);
  });
  const isDefault = computed(
    () => input().selectedAgentId !== null && input().selectedAgentId === defaultId(),
  );
  const enabled = computed(
    () =>
      Boolean(input().selectedAgentId) &&
      input().access.canUpdateConfig &&
      !saving() &&
      !isDefault(),
  );
  return {
    /** Null while the gateway asks for a choice. */
    defaultId,
    isDefault,
    enabled,
    label: computed(() =>
      saving() ? t("common.saving") : t(isDefault() ? "agents.default" : "agents.setDefault"),
    ),
    async setDefault(): Promise<void> {
      const { onSetDefault, selectedAgentId } = input();
      if (selectedAgentId && enabled()) {
        await writes.track(onSetDefault(selectedAgentId));
      }
    },
  };
}

export type AgentCronRunInput = Pick<AgentsPageView["cron"], "onRunNow"> & {
  canRunNow: boolean;
  readState: () => CronState;
};

/** Starts a job of the agent. One start at a time for each agent and connection. */
export function createAgentCronRun(input: () => AgentCronRunInput) {
  const running = signal<readonly AgentCronRead[]>([]);
  const enabled = computed(() => {
    const { canRunNow, readState } = input();
    const scope = readState();
    return canRunNow && !running().some((run) => run.scope === scope);
  });
  return {
    enabled,
    async run(jobId: string): Promise<void> {
      const receipt = enabled() ? input().onRunNow(jobId) : undefined;
      if (!receipt) {
        return;
      }
      running.update((current) => [...current, receipt]);
      try {
        await receipt.completion;
      } catch {
        // The page shows the failure from the command read.
      } finally {
        running.update((current) => current.filter((run) => run !== receipt));
      }
    },
  };
}

const CHANNEL_FIELDS = ["groupPolicy", "streamMode", "dmPolicy"] as const;

function isAccountConnected(account: ChannelAccountSnapshot): boolean {
  if (typeof account.connected === "boolean" || typeof account.running === "boolean") {
    return account.connected === true || account.running === true;
  }
  const { probe } = account;
  return Boolean(probe && typeof probe === "object" && "ok" in probe && probe.ok);
}

/** The channels of the gateway in short, for the agent that answers in them. */
export function describeAgentChannels(
  snapshot: ChannelsStatusSnapshot | null,
  configForm: Record<string, unknown> | null,
) {
  if (!snapshot) {
    return [];
  }
  const ids = new Set([
    ...(snapshot.channelOrder ?? []),
    ...(snapshot.channelMeta ?? []).map((entry) => entry.id),
    ...Object.keys(snapshot.channelAccounts ?? {}),
  ]);
  return Array.from(ids, (id) => {
    const accounts = snapshot.channelAccounts?.[id] ?? [];
    const connected = accounts.filter(isAccountConnected).length;
    const configured = accounts.filter((account) => account.configured).length;
    const enabled = accounts.filter((account) => account.enabled).length;
    const total = accounts.length;
    return {
      id,
      label:
        snapshot.channelMeta?.find((entry) => entry.id === id)?.label ||
        (snapshot.channelLabels?.[id] ?? id),
      details: [
        id,
        configured
          ? t("agents.channels.configuredCount", { count: String(configured) })
          : t("agents.channels.notConfigured"),
        total
          ? t("agents.channels.enabledCount", { count: String(enabled) })
          : t("common.disabled"),
        ...resolveChannelExtras({ configForm, channelId: id, fields: CHANNEL_FIELDS }).map(
          (extra) => `${extra.label}: ${extra.value}`,
        ),
      ],
      needsSetup: configured === 0,
      status: {
        kind: connected > 0 ? ("ok" as const) : total ? ("warn" as const) : ("muted" as const),
        label: total
          ? t("agents.channels.connectedCount", {
              connected: String(connected),
              total: String(total),
            })
          : t("agents.channels.noAccounts"),
      },
    };
  });
}
