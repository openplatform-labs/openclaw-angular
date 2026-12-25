import type { ApplicationContext } from "@ui/app/context.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { listSelectableAgents, normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { automationGroups } from "@ui/lib/cron/automation-groups.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionNavigationAgentId } from "@ui/lib/sessions/route-navigation.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import type { SectionFilterOptions, SidebarSectionFilterPicker } from "../sessions/section-filter";
import {
  automationsFilter,
  automationsFiltered,
  DEFAULT_AUTOMATIONS_FILTER,
  setAutomationsFilter,
  type AutomationsFilter,
} from "./substitutes/automations-filter";

registerEnglishCatalog(registerCronEnglish);

/** The filter of the automations, for its popover in the sidebar and on the Automations page. */
export function automationFilterOptions(
  context: ApplicationContext | undefined,
): SectionFilterOptions {
  return {
    label: t("cron.list.filters"),
    resetLabel: t("cron.jobs.reset"),
    filtered: automationsFiltered,
    onReset: () => setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER),
    pickers: () => [
      ...agentPicker(context),
      choice("status", t("cron.runs.status"), [
        { value: "all", label: t("cron.tabs.all") },
        ...automationGroups.map((value) => ({ value, label: t(`cron.tabs.${value}`) })),
      ]),
      choice("scheduleKind", t("cron.jobs.schedule"), [
        { value: "all", label: t("cron.jobs.all") },
        { value: "at", label: t("cron.form.repeatOnce") },
        { value: "every", label: t("cron.form.repeatInterval") },
        { value: "cron", label: calendarSchedules() },
        { value: "event", label: t("cron.events.label") },
        { value: "on-exit", label: t("cron.form.repeatOnExit") },
        { value: "stream", label: t("cron.form.repeatStream") },
      ]),
      choice("lastRun", t("cron.jobs.lastRun"), [
        { value: "all", label: t("cron.jobs.all") },
        { value: "ok", label: t("cron.runs.runStatusOk") },
        { value: "error", label: t("cron.runs.runStatusError") },
        { value: "skipped", label: t("cron.runs.runStatusSkipped") },
        { value: "unknown", label: t("cron.runs.runStatusUnknown") },
      ]),
      choice("trigger", t("cron.jobs.condition"), [
        { value: "all", label: t("cron.jobs.all") },
        { value: "conditional", label: t("cron.jobs.conditional") },
        { value: "unconditional", label: t("cron.jobs.unconditional") },
      ]),
      choice("sort", t("cron.jobs.sort"), [
        { value: "name", label: t("cron.jobs.name") },
        { value: "nextRunAtMs", label: t("cron.jobs.nextRun") },
        { value: "updatedAtMs", label: t("cron.jobs.recentlyUpdated") },
      ]),
      choice("sortDir", t("cron.jobs.direction"), [
        { value: "asc", label: t("cron.jobs.ascending") },
        { value: "desc", label: t("cron.jobs.descending") },
      ]),
    ],
  };
}

/** Nothing to choose with one agent. */
function agentPicker(context: ApplicationContext | undefined): SidebarSectionFilterPicker[] {
  const agents = listSelectableAgents(context?.agents.state.agentsList?.agents ?? []);
  if (agents.length < 2) {
    return [];
  }
  const { agentId } = automationsFilter();
  const selected = agentId ?? (context ? resolveSessionNavigationAgentId(context) : "");
  return [
    {
      id: "sidebar-automations-agent",
      label: t("agentScope.label"),
      value: agentId === null ? "" : selected,
      options: [
        { value: "", label: t("agentScope.allAgents") },
        ...agents.map((agent) => ({
          value: normalizeAgentId(agent.id),
          label: normalizeAgentLabel(agent),
        })),
      ],
      onChange: (value) => setAutomationsFilter({ ...automationsFilter(), agentId: value || null }),
    },
  ];
}

function calendarSchedules(): string {
  return new Intl.ListFormat(getLocale(), { type: "disjunction" }).format([
    t("cron.schedule.hourly"),
    t("cron.schedule.daily"),
    t("cron.schedule.weekly"),
    t("cron.schedule.monthly"),
    t("cron.schedule.custom"),
  ]);
}

function choice<K extends Exclude<keyof AutomationsFilter, "agentId">>(
  key: K,
  label: string,
  options: readonly { value: AutomationsFilter[K]; label: string }[],
): SidebarSectionFilterPicker {
  return {
    id: `sidebar-automations-${key}`,
    label,
    value: automationsFilter()[key],
    options,
    onChange: (value) => {
      const option = options.find((candidate) => candidate.value === value);
      if (option) {
        setAutomationsFilter({ ...automationsFilter(), [key]: option.value });
      }
    },
  };
}
