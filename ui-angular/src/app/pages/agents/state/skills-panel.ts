import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { normalizeStringEntries } from "@openclaw/normalization-core/string-normalization";
import { computed, signal, untracked } from "@angular/core";
import type { SkillStatusReport } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveAgentConfig } from "@ui/lib/agents/display.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { groupSkills } from "@ui/lib/skills-grouping.ts";
import {
  computeSkillMissing,
  computeSkillReasons,
  isWorkshopSkill,
} from "@ui/lib/skills-shared.ts";
import { ReportedAgentSkillsResetError } from "@ui/pages/agents/skills.ts";
import type { AgentsPageView } from "./agents-page-state";
import { createSettledRead } from "./settled-read";
import type { AgentConfigState } from "./tool-access";

registerSettingsEnglish();

export type AgentSkillsInput = Omit<AgentConfigState, "configDirty"> &
  AgentsPageView["agentSkills"] & {
    data: Pick<
      ReturnType<AgentsPageView["readData"]>,
      "agentSkillsAgentId" | "agentSkillsRead" | "agentSkillsReport" | "requestGeneration"
    >;
    agentId: string;
    configForm: Record<string, unknown> | null;
    canPatchConfig: boolean;
  };

/** The skills one agent may use. Call it in an injection context. */
export function createAgentSkillsPanel(input: () => AgentSkillsInput) {
  const read = createSettledRead(() => {
    const { agentId, data } = input();
    return data.agentSkillsRead?.agentId === agentId ? data.agentSkillsRead.result : null;
  });
  const pending = computed(() => read().pending);
  const readError = computed(() => {
    const { error } = read();
    return error === undefined ? undefined : formatUiError(error);
  });
  const report = computed(() => {
    const { agentId, data } = input();
    return read().value ?? (data.agentSkillsAgentId === agentId ? data.agentSkillsReport : null);
  });

  const config = computed(() => resolveAgentConfig(input().configForm, input().agentId));
  /** A reset of another agent or connection does not belong here. */
  const scope = computed(() => `${input().agentId}:${input().data.requestGeneration}`);
  const reset = signal<{ scope: string; error?: string } | null>(null);
  const currentReset = computed(() => (reset()?.scope === scope() ? reset() : null));
  const resetting = computed(() => currentReset() !== null && !currentReset()?.error);
  /** A running reset shows its result at once. */
  const explicit = computed(() => !resetting() && Array.isArray(config().entry?.skills));
  const allowlist = computed(() => {
    const { defaults, entry } = config();
    const skills = explicit() ? entry?.skills : defaults?.skills;
    return Array.isArray(skills) ? new Set(normalizeStringEntries(skills)) : undefined;
  });
  const configReady = computed(() => {
    const { configForm, configLoading, configSaving } = input();
    return configForm !== null && !configLoading && !configSaving && !resetting();
  });
  const editable = computed(() => input().canUpdateConfig && configReady());
  const canReset = computed(() => input().canPatchConfig && explicit() && configReady());

  const skills = computed(() => report()?.skills ?? []);
  const searchable = computed(() =>
    skills().map((skill) => ({
      skill,
      text: normalizeLowercaseStringOrEmpty(
        [skill.name, skill.description, skill.source].join(" "),
      ).normalize("NFC"),
    })),
  );
  const needle = computed(() => normalizeLowercaseStringOrEmpty(input().filter).normalize("NFC"));
  const shown = computed(() =>
    needle()
      ? searchable().flatMap(({ skill, text }) => (text.includes(needle()) ? [skill] : []))
      : skills(),
  );
  const isEnabled = (skill: SkillStatusReport["skills"][number]) =>
    isWorkshopSkill(skill) || (allowlist()?.has(skill.name) ?? true);
  const inventoryReady = computed(() => !readError() && report() !== null);

  return {
    pending,
    resetting,
    editable,
    canReset,
    policy: computed(() =>
      t(
        input().configForm === null
          ? "agents.skillsPanel.loadConfig"
          : allowlist() === undefined
            ? "agents.skillsPanel.allEnabled"
            : explicit()
              ? "agents.skillsPanel.customAllowlist"
              : "agents.skillsPanel.inheritedAllowlist",
      ),
    ),
    missingReport: computed(() => report() === null && !pending()),
    error: computed(() => readError() ?? currentReset()?.error),
    enabled: computed(() =>
      input().configForm !== null && skills().length > 0
        ? { count: skills().filter(isEnabled).length, total: skills().length }
        : null,
    ),
    /** Undefined until the list can be trusted. */
    shownCount: computed(() => (inventoryReady() ? shown().length : undefined)),
    groups: computed(() =>
      groupSkills(shown()).map((group) => ({
        id: group.id,
        label: group.label,
        startsOpen: needle() !== "" || (group.id !== "workspace" && group.id !== "built-in"),
        skills: group.skills.map((skill) => {
          const learned = isWorkshopSkill(skill);
          return {
            skill,
            /** Learned skills are always on. */
            learned,
            enabled: isEnabled(skill),
            disabled: learned || !editable(),
            missing: computeSkillMissing(skill),
            reasons: computeSkillReasons(skill),
          };
        }),
      })),
    ),
    toggle(name: string, enabled: boolean): void {
      const skill = skills().find((candidate) => candidate.name === name);
      if (editable() && skill && !isWorkshopSkill(skill)) {
        input().onToggle(input().agentId, name, enabled);
      }
    },
    disableAll(): void {
      if (editable()) {
        input().onDisableAll(input().agentId);
      }
    },
    refresh(): void {
      if (!pending()) {
        input().onRefresh();
      }
    },
    /** Takes the skills of the defaults again. */
    async reset(): Promise<void> {
      if (!untracked(canReset)) {
        return;
      }
      const completion = input().onClear(input().agentId);
      if (!completion) {
        return;
      }
      const running = { scope: scope() };
      reset.set(running);
      let error: string | undefined;
      try {
        await completion;
      } catch (failure) {
        // The config owner already reported this failure.
        error =
          failure instanceof ReportedAgentSkillsResetError ? undefined : formatUiError(failure);
      }
      if (reset() === running) {
        reset.set(error ? { ...running, error } : null);
      }
    },
  };
}

export type AgentSkillsPanel = ReturnType<typeof createAgentSkillsPanel>;
