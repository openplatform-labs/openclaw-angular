import { computed, linkedSignal } from "@angular/core";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import type {
  SessionMenuActions,
  SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerSessionPeopleEnglish } from "@ui/i18n/locales/en-session-people.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import type { SessionOwnerMenu } from "../substitutes/session-owner-menu";
import type { SessionMenuEntry } from "./session-menu.types";

registerEnglishCatalog(registerSessionMenuEnglish);
registerEnglishCatalog(registerSessionPeopleEnglish);

const terms = (text: string) => foldSearchCase(text.toLocaleLowerCase()).normalize("NFC");

/** The people and agents that a session can be assigned to, with a search. */
export function createSessionOwnerEntries(
  actions: Pick<SessionMenuActions, "actionDisabled">,
  ownerMenu: Pick<SessionOwnerMenu, "snapshot">,
  readState: () => Pick<SessionMenuActionsState, "actionDisabledReasons" | "currentOwner">,
): () => readonly SessionMenuEntry[] {
  const { snapshot } = ownerMenu;
  const query = linkedSignal({
    // A computed, so that other changes of the snapshot do not clear the search.
    source: computed(() => snapshot().searchGeneration),
    computation: () => "",
  });
  const search = computed(() => ({
    label: t("sessionsView.searchPeople"),
    query: query.asReadonly(),
    setQuery: (value: string) => query.set(value),
  }));
  const isSelf = (owner: SessionOwnerOption) => {
    const { self } = snapshot();
    return self !== null && owner.type === self.type && owner.id === self.id;
  };
  const currentId = () => {
    const { currentOwner } = readState();
    return currentOwner?.identity?.id ?? currentOwner?.id;
  };

  const status = (): SessionMenuEntry[] => {
    const { connected, error, loading } = snapshot();
    if (!connected) {
      return [];
    }
    if (loading) {
      return [{ id: "owners-loading", label: t("common.loading"), disabled: true }];
    }
    return error
      ? [
          { kind: "message", id: "owners-error", role: "alert", label: error },
          { id: "reload-owners", label: t("common.retry"), closeOnSelect: false },
        ]
      : [];
  };

  const matches = computed(() => {
    const options = [...snapshot().owners];
    const { currentOwner } = readState();
    const id = currentId();
    // The list may not have reached the current owner yet.
    if (
      currentOwner?.type === "human" &&
      id &&
      !options.some((owner) => owner.type === "human" && owner.id === id)
    ) {
      options.push({ ...currentOwner, type: "human", id });
    }
    const wanted = terms(query().trim()).split(/\s+/u);
    return options.filter((owner) => {
      const text = terms(
        [owner.label, owner.id, owner.type, isSelf(owner) ? t("sessionsView.assignToMe") : ""].join(
          " ",
        ),
      );
      return wanted.every((term) => text.includes(term));
    });
  });

  return computed((): readonly SessionMenuEntry[] => {
    const { error, loading, owners } = snapshot();
    if (owners.length <= 1) {
      return status();
    }
    const { actionDisabledReasons, currentOwner } = readState();
    const options = matches();
    return [
      { kind: "search", id: "owners-search", search: search() },
      ...options.map((owner): SessionMenuEntry => {
        const checked = owner.type === currentOwner?.type && owner.id === currentId();
        return {
          id: `assign-owner:${owner.type}:${encodeURIComponent(owner.id)}`,
          label: isSelf(owner) ? t("sessionsView.assignToMe") : (owner.label ?? owner.id),
          type: "radio",
          checked,
          disabled: actions.actionDisabled("assign-owner") || checked,
          title: actionDisabledReasons["assign-owner"],
          owner,
        };
      }),
      ...(options.length === 0 && !loading && !error
        ? [
            {
              kind: "message" as const,
              id: "owners-empty",
              role: "status" as const,
              label: t("sessionsView.noPeopleMatch"),
            },
          ]
        : []),
      ...status(),
    ];
  });
}
