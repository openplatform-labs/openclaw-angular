import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { nextBooleanToolOverrides } from "@ui/lib/sessions/tool-overrides.ts";
import type { ChatComposerMenuSkill } from "@ui/pages/chat/composer-capability-types.ts";
import { librarySkillEntries } from "./library-view";
import {
  backItem,
  divider,
  group,
  item,
  message,
  scrollGroup,
  section,
  toggleItem,
  type PlusMenuEntry,
} from "./plus-menu-entries";
import type { CapabilityInput } from "./plus-menu-options";

registerEnglishCatalog(registerChatComposerMenuEnglish);

/** The skills of the agent, with what the session turned on or off. */
export type SkillsRead =
  | { readonly state: "loading" }
  | { readonly state: "failed" }
  | { readonly state: "ready"; readonly skills: readonly ChatComposerMenuSkill[] | null };

const isUnavailable = (skill: ChatComposerMenuSkill) => Boolean(skill.missingDeps || skill.blocked);

function skillEntries(
  skills: readonly ChatComposerMenuSkill[],
  blocked: string | null,
  options: { readonly searching: boolean; readonly afterLibrary: boolean },
): readonly PlusMenuEntry[] {
  const entries: PlusMenuEntry[] = [];
  const add = (id: "agent" | "unavailable", rows: readonly PlusMenuEntry[]) => {
    if (rows.length > 0) {
      entries.push(
        group(`${id}-skills`, [
          ...(entries.length > 0 || options.afterLibrary ? [divider(`${id}-divider`)] : []),
          section(
            `${id}-heading`,
            t(
              id === "agent"
                ? "chat.composer.menu.agentWorkspace"
                : "chat.composer.menu.unavailable",
            ),
          ),
          ...rows,
        ]),
      );
    }
  };
  add(
    "agent",
    skills
      .filter((skill) => !isUnavailable(skill))
      .map(({ key, name, emoji, enabled }) =>
        toggleItem(`skill:${key}`, name, {
          emoji,
          icon: "wandSparkles",
          checked: enabled,
          disabled: blocked !== null,
          reason: blocked,
        }),
      ),
  );
  add(
    "unavailable",
    skills.filter(isUnavailable).map(({ key, name, emoji, missingDeps }) =>
      item(`skill:${key}`, name, {
        emoji,
        icon: "wandSparkles",
        disabled: true,
        reason: t(
          missingDeps ? "chat.composer.menu.depsMissing" : "chat.composer.menu.skillBlocked",
        ),
      }),
    ),
  );
  return entries.length > 0 || options.afterLibrary
    ? entries
    : [
        message(
          "skills-empty",
          t(options.searching ? "chat.composer.menu.noMatches" : "chat.composer.menu.noSkills"),
        ),
      ];
}

/** Port of the skills view in ui/src/pages/chat/components/chat-composer-plus-menu-subview.tsx. */
export function skillsEntries(
  input: CapabilityInput,
  read: SkillsRead,
  query: string,
): readonly PlusMenuEntry[] {
  const { capabilities } = input;
  const needle = query.trim().toLowerCase().normalize("NFC");
  const matches = (text: string) => text.toLowerCase().normalize("NFC").includes(needle);
  const library = librarySkillEntries(capabilities.library, matches);
  const afterLibrary = library.length > 0;
  const agent = (): readonly PlusMenuEntry[] => {
    const separator = afterLibrary ? [divider("agent-divider")] : [];
    switch (read.state) {
      case "failed":
        return [
          ...separator,
          message("skills-error", t("chat.composer.menu.skillsLoadFailed"), "alert"),
        ];
      case "loading":
        return [
          ...separator,
          section("agent-heading", t("chat.composer.menu.agentWorkspace")),
          {
            kind: "skeleton",
            id: "skills-loading",
            label: t("chat.composer.menu.loadingSkills"),
          },
        ];
      case "ready":
        return skillEntries(
          (read.skills ?? []).filter(({ name }) => matches(name)),
          capabilities.mutationBlockedReason,
          { searching: needle !== "", afterLibrary },
        );
    }
  };
  return [
    backItem(t("chat.composer.menu.skills")),
    divider("skills-header-divider"),
    scrollGroup("skills-list", [
      ...(afterLibrary ? [group("library-skills", library)] : []),
      ...agent(),
    ]),
    group("skills-footer", [
      divider("skills-manage-divider"),
      item("manage-skills", t("chat.composer.menu.manageSkills"), {
        icon: "settings",
        href: pathForRoute("skills", capabilities.basePath),
      }),
    ]),
  ];
}

export function toggleSkill({ capabilities, toolOverrides }: CapabilityInput, key: string): void {
  const skill = capabilities.skills?.find((entry) => entry.key === key);
  if (skill && !isUnavailable(skill) && !capabilities.mutationBlockedReason) {
    capabilities.onPatchToolOverrides(
      nextBooleanToolOverrides(
        toolOverrides,
        "skills",
        skill.key,
        !skill.enabled,
        skill.baseEnabled,
      ),
    );
  }
}
