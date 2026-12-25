import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SidebarPeoplePreferences } from "../session-data/sidebar-people";
import type { SectionFilterOptions } from "../sessions/section-filter";

registerSessionMenuEnglish();

/** `people` changes in place. Make new options after each publication of the sidebar. */
export function peopleFilterOptions(people: SidebarPeoplePreferences): SectionFilterOptions {
  return {
    label: t("presence.filters.label"),
    resetLabel: t("presence.filters.reset"),
    resetId: "sidebar-people-reset",
    filtered: () =>
      people.statusFilter !== "all" ||
      people.sortMode !== "presence" ||
      people.presenceFilter !== "online",
    onReset: () => {
      people.resetView();
      if (!isMobileNavLayout()) {
        people.set("presenceFilter", "online");
      }
    },
    pickers: () => [
      choice(people, "presenceFilter", "sidebar-people-presence", t("presence.usersTitle"), [
        { value: "online", label: t("presence.rosterTitle") },
        { value: "all", label: t("presence.allUsers") },
      ]),
      choice(people, "statusFilter", "sidebar-people-status", t("sessionsView.status"), [
        { value: "all", label: t("sessionsView.all") },
        { value: "running", label: t("common.running") },
      ]),
      choice(people, "sortMode", "sidebar-people-sort", t("chat.sidebar.sortBy"), [
        { value: "presence", label: t("presence.filters.presence") },
        { value: "running", label: t("presence.filters.running") },
        { value: "open", label: t("presence.filters.total") },
        { value: "name", label: t("presence.filters.name") },
      ]),
    ],
  };
}

function choice<K extends "presenceFilter" | "statusFilter" | "sortMode">(
  people: SidebarPeoplePreferences,
  key: K,
  id: string,
  label: string,
  options: readonly { value: SidebarPeoplePreferences[K]; label: string }[],
) {
  return {
    id,
    label,
    value: people[key],
    options,
    onChange: (value: string) => {
      const option = options.find((candidate) => candidate.value === value);
      if (option) {
        people.set(key, option.value);
      }
    },
  };
}
