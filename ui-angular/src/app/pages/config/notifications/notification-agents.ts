import { computed, linkedSignal, type Signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ConfigPageProps } from "../appearance-preferences/config-props";

registerEnglishCatalog(registerSettingsEnglish);

/** The gateway stores no more, repeated ids included. */
const AGENT_LIMIT = 128;

export type NotificationAgentCatalog = Partial<ConfigPageProps["notificationAgents"]>;
export type AgentSelectionMode = "inherit" | "all" | "specific";
export type AgentSelection = { readonly mode: AgentSelectionMode; readonly ids: readonly string[] };
export type AgentOption = {
  readonly id: string;
  readonly name: string;
  /** Chosen earlier, but not in the list of today. */
  readonly missing: boolean;
};

/** Which agents a row notifies for, with their names. `full` tells agents of the same name apart. */
export function summarizeAgents(
  catalog: NotificationAgentCatalog | undefined,
  ids: readonly string[] | undefined,
  inherited: readonly string[] | undefined,
): { compact: string; full: string } {
  const agents = catalog?.agentsList?.agents;
  const selected = (ids ?? inherited ?? []).map((id) => {
    const agent = agents?.find((entry) => entry.id === id);
    const name = agent ? normalizeAgentLabel(agent) : id;
    const repeated = agents?.some(
      (entry) => entry.id !== id && normalizeAgentLabel(entry) === name,
    );
    return { name, full: repeated ? `${name} (${id})` : name };
  });
  const full =
    selected.map((agent) => agent.full).join(", ") || t("configView.notifications.allAgents");
  const compact =
    selected.length > 1
      ? t("configView.notifications.agentsSelected", { count: String(selected.length) })
      : (selected[0]?.name ?? full);
  const scoped = (names: string) =>
    ids ? names : t("configView.notifications.inheritAgents", { agents: names });
  return { compact: scoped(compact), full: scoped(full) };
}

export function selectionOf(ids: readonly string[] | undefined): AgentSelection {
  return { mode: !ids ? "inherit" : ids.length ? "specific" : "all", ids: ids ?? [] };
}

export function selectedIds({ mode, ids }: AgentSelection): string[] | undefined {
  return mode === "inherit" ? undefined : mode === "all" ? [] : [...ids];
}

type DialogInputs = {
  readonly initial: Signal<AgentSelection>;
  readonly catalog: Signal<NotificationAgentCatalog | undefined>;
  readonly savedIds: Signal<readonly string[] | undefined>;
  readonly query: Signal<string>;
};

/** What the dialog holds until it is saved. */
export function createAgentSelection({ initial, catalog, savedIds, query }: DialogInputs) {
  const selection = linkedSignal(initial);
  const chosen = computed(() => new Set(selection().ids));
  const roster = computed(() =>
    (catalog()?.agentsList?.agents ?? []).map((agent) => ({
      id: agent.id,
      name: normalizeAgentLabel(agent),
      missing: false,
    })),
  );
  const options = computed((): AgentOption[] => {
    const known = new Set(roster().map(({ id }) => id));
    const missing = [...new Set([...(savedIds() ?? []), ...selection().ids])]
      .filter((id) => !known.has(id))
      .map((id) => ({ id, name: id, missing: true }));
    return [...roster(), ...missing];
  });
  const listed = computed(() => Boolean(catalog()?.agentsList?.agents));
  const loading = computed(() => Boolean(catalog()?.agentsLoading));
  const failed = computed(() => Boolean(catalog()?.agentsError) || (!listed() && !loading()));
  const rows = computed(() => {
    const search = query().trim().toLocaleLowerCase();
    return search
      ? options().filter(({ name, id }) =>
          [name, id].some((value) => value.toLocaleLowerCase().includes(search)),
        )
      : options();
  });

  const count = computed(() => selection().ids.length);

  return {
    selection: selection.asReadonly(),
    count,
    rows,
    loading,
    failed,
    empty: computed(() => listed() && !loading() && !failed() && rows().length === 0),
    full: computed(() => count() >= AGENT_LIMIT),
    incomplete: computed(() => selection().mode === "specific" && count() === 0),
    isChosen: (id: string) => chosen().has(id),
    setMode: (mode: AgentSelectionMode) => selection.update((current) => ({ ...current, mode })),
    choose(id: string, checked: boolean): void {
      selection.update((current) => ({
        ...current,
        ids: checked ? [...current.ids, id] : current.ids.filter((entry) => entry !== id),
      }));
    },
  };
}
