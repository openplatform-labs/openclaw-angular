import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatComposerPlusMenuView } from "@ui/pages/chat/composer-capability-types.ts";
import type { ComposerLibraryProps } from "@ui/pages/chat/composer-library-session.ts";
import {
  backItem,
  divider,
  item,
  message,
  scrollGroup,
  section,
  type PlusMenuEntry,
} from "./plus-menu-entries";

registerEnglishCatalog(registerChatComposerMenuEnglish);

// Port of ui/src/pages/chat/components/chat-composer-library-menu.tsx.

function libraryStatus(library: ComposerLibraryProps): readonly PlusMenuEntry[] {
  if (library.error) {
    return [
      message("library-error", library.error, "alert"),
      item("library-reload", t("common.retry"), { icon: "refresh" }),
    ];
  }
  return library.loading ? [message("library-loading", t("common.loading"), "status")] : [];
}

/** The skills that the session took from libraries, above those of the agent. */
export function librarySkillEntries(
  library: ComposerLibraryProps | undefined,
  matches: (text: string) => boolean,
): readonly PlusMenuEntry[] {
  if (!library) {
    return [];
  }
  const busy = library.busy || library.loading;
  const session = library.result?.session;
  const entries: readonly PlusMenuEntry[] = [
    ...libraryStatus(library),
    ...(session?.selections ?? []).map((pin) =>
      item(`library-selected:${pin.skillId}`, `${pin.slug} ${pin.ownerLabel}`, {
        text: pin.slug,
        note: pin.ownerLabel,
        icon: "wandSparkles",
        disabled: busy,
        opens: true,
      }),
    ),
    ...(session
      ? [
          item("library-add", t("chat.composer.menu.addFromLibraries"), {
            icon: "plus",
            disabled: busy || !library.canWrite,
            opens: true,
          }),
        ]
      : []),
  ];
  const shown = entries.filter((entry) => entry.kind !== "item" || matches(entry.label));
  return shown.length > 0
    ? [section("library-heading", t("chat.composer.menu.fromLibraries")), ...shown]
    : [];
}

/** One skill of a library. */
export function libraryPinEntries(
  library: ComposerLibraryProps | undefined,
  skillId: string,
): readonly PlusMenuEntry[] {
  const pin = library?.result?.session?.selections.find((entry) => entry.skillId === skillId);
  const header = [
    backItem(pin?.slug ?? t("chat.composer.menu.skills")),
    divider("library-header-divider"),
  ];
  if (!library) {
    return header;
  }
  const status = libraryStatus(library);
  if (!pin) {
    return [...header, scrollGroup("library-list", status)];
  }
  const disabled = library.busy || library.loading;
  const latest = library.result?.entries.find((entry) => entry.skillId === skillId);
  const actions = library.canWrite
    ? [
        item(`library-refresh:${pin.skillId}`, t("chat.composer.menu.updateSkill"), {
          icon: "refresh",
          disabled,
          detail:
            latest && latest.revision !== pin.revision
              ? t("chat.composer.menu.newVersion")
              : undefined,
        }),
        divider("library-remove-divider"),
        item(`library-detach:${pin.skillId}`, t("chat.composer.menu.removeSkill"), {
          icon: "x",
          danger: true,
          disabled,
        }),
      ]
    : [];
  return [
    ...header,
    scrollGroup("library-list", [
      ...status,
      section("library-owner", t("chat.composer.menu.libraryOwner", { owner: pin.ownerLabel })),
      message("library-description", pin.description),
      divider("library-actions-divider"),
      item(`library-read:${pin.skillId}`, t("chat.composer.menu.readSkill"), {
        icon: "book",
        disabled,
        opens: true,
      }),
      ...actions,
    ]),
  ];
}

/** Everything that can be added, together with what the session has already. */
export function libraryAddEntries(
  library: ComposerLibraryProps | undefined,
): readonly PlusMenuEntry[] {
  const header = [
    backItem(t("chat.composer.menu.addFromLibraries")),
    divider("library-add-header"),
  ];
  if (!library) {
    return header;
  }
  const session = library.result?.session;
  const selected = new Set(session?.selections.map((pin) => pin.skillId));
  const attachable = session?.attachable ?? [];
  const rows = [
    ...attachable,
    ...(library.result?.entries ?? []).filter(
      ({ skillId }) => selected.has(skillId) && !attachable.some((pin) => pin.skillId === skillId),
    ),
  ];
  return [
    ...header,
    scrollGroup("library-list", [
      ...libraryStatus(library),
      ...rows.map((pin) =>
        item(`library-attach:${pin.skillId}`, pin.name || pin.slug, {
          note: `${pin.ownerLabel} · ${pin.description}`,
          icon: "wandSparkles",
          selected: selected.has(pin.skillId),
          disabled:
            library.loading || library.busy || !library.canWrite || selected.has(pin.skillId),
        }),
      ),
    ]),
  ];
}

/** False when the row is not one of a library. */
export function selectLibraryItem(
  id: string,
  library: ComposerLibraryProps | undefined,
  changeView: (view: ChatComposerPlusMenuView) => void,
): boolean {
  if (!id.startsWith("library-")) {
    return false;
  }
  if (id === "library-add") {
    changeView("libraries");
    return true;
  }
  if (id === "library-reload") {
    library?.onReload();
    return true;
  }
  if (!library || library.loading || library.busy) {
    return true;
  }
  const separator = id.indexOf(":");
  const action = id.slice(0, separator);
  const skillId = id.slice(separator + 1);
  const session = library.result?.session;
  const pin = session?.selections.find((entry) => entry.skillId === skillId);
  if (action === "library-selected" && pin) {
    changeView(`library:${pin.skillId}`);
  } else if (action === "library-read" && pin) {
    library.onRead(pin.skillId, pin.revision);
  } else if (library.canWrite) {
    const attachable = session?.attachable.find((entry) => entry.skillId === skillId);
    if (action === "library-attach" && attachable) {
      library.onActivate("attach", attachable.skillId, attachable.revision);
    } else if (action === "library-detach" && pin) {
      library.onActivate("detach", pin.skillId);
      changeView("skills");
    } else if (action === "library-refresh" && pin) {
      library.onActivate("refresh", pin.skillId);
    }
  }
  return true;
}
