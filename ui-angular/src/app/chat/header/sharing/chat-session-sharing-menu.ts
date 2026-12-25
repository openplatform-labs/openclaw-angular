import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  type Signal,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerSessionPeopleEnglish } from "@ui/i18n/locales/en-session-people.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  VISIBILITY_LABEL_KEYS,
  type ChatSessionSharingOutcome,
  type ChatSessionSharingProps,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { SessionMenuSearch } from "../../../shared/session-actions/views/session-menu-search";
import { permissionRow } from "./permission-row";
import { visibilityIcon } from "./sharing-modes";
import { ChatSessionSharingPerson } from "./sharing-person";
import { allowedVisibilities, createChatSessionSharingPresentation } from "./sharing-presentation";
import {
  projectChatSessionSharingRoster,
  searchRoster,
  type ChatSessionSharingRosterRow,
} from "./sharing-roster";

registerEnglishCatalog(registerChatSessionSharingEnglish);
registerEnglishCatalog(registerSessionPeopleEnglish);

/** One line of text between the rows of the sharing menu. */
@Component({
  selector: "app-chat-session-sharing-note",
  template: `
    @switch (kind()) {
      @case ("error") {
        <div class="chat-pane__sharing-status chat-pane__sharing-status--error" role="alert">
          {{ text() }}
        </div>
      }
      @case ("empty") {
        <div class="people-menu__status" role="status">{{ text() }}</div>
      }
      @case ("fixed") {
        <span>{{ text() }}</span>
      }
      @default {
        <div class="chat-pane__sharing-status">{{ text() }}</div>
      }
    }
  `,
  styleUrl: "./styles/sharing-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingNote {
  readonly text = input.required<string>();
  readonly kind = input<"status" | "error" | "empty" | "fixed">("status");
}

/** The people of the sharing menu, before the gateway has answered. */
@Component({
  selector: "app-chat-session-sharing-members-loading",
  template: `
    @for (row of rows; track row) {
      <div class="chat-pane__sharing-member-skeleton" aria-hidden="true">
        <span class="skeleton chat-pane__sharing-member-skeleton-icon"></span>
        <span class="skeleton chat-pane__sharing-member-skeleton-label"></span>
      </div>
    }
  `,
  styleUrl: "./styles/sharing-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-pane__sharing-members-loading",
    role: "status",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingMembersLoading {
  readonly label = input.required<string>();
  protected readonly rows = [0, 1, 2];
}

export interface ChatSessionSharingMenu {
  readonly items: Signal<readonly MenuEntry[]>;
  select(value: string): Promise<void | ChatSessionSharingOutcome>;
}

/**
 * The sharing page of the session menu in a narrow pane, where the header has no room for the
 * panel. Port of ui/src/pages/chat/components/chat-session-sharing-menu.tsx. Needs an injection
 * context.
 */
export function createChatSessionSharingMenu(
  source: () => ChatSessionSharingProps | null | undefined,
): ChatSessionSharingMenu {
  const presentation = createChatSessionSharingPresentation(source);
  const query = linkedSignal({ source: presentation.scope, computation: () => "" });

  const items = computed((): readonly MenuEntry[] => {
    const props = source();
    if (!props) {
      return [];
    }
    const { session, state, visibilityDisabledReason, publicShareDisabledReason } = props;
    const result = state?.result;
    const busy = presentation.busy() || state?.loading === true;
    const visibility = session?.visibility ?? "shared";
    const allowed = allowedVisibilities(props);
    const canPublish = visibility === "draft" && allowed.includes("shared");
    const entries: MenuEntry[] = [];

    if (canPublish) {
      entries.push(
        {
          id: "visibility:shared",
          label: t("chat.sessionSharing.publishDraft"),
          class: "chat-pane__publish-draft",
          icon: iconData.users,
          disabled: busy || visibilityDisabledReason !== undefined,
          title: visibilityDisabledReason,
        },
        { kind: "separator", id: "publish-separator" },
      );
    }
    entries.push({
      kind: "heading",
      id: "visibility-title",
      label: t("chat.sessionSharing.visibility"),
    });
    for (const option of allowed) {
      if (canPublish && option === "shared") {
        continue;
      }
      entries.push({
        id: `visibility:${option}`,
        label: t(VISIBILITY_LABEL_KEYS[option]),
        class: "chat-pane__sharing-visibility-item",
        type: "radio",
        checked: option === visibility,
        disabled: busy || visibilityDisabledReason !== undefined,
        title: visibilityDisabledReason,
        icon: visibilityIcon(option),
      });
    }

    if (props.onPublicShareChange) {
      const published = Boolean(result?.publicShare);
      entries.push(
        { kind: "separator", id: "public-separator" },
        { kind: "heading", id: "public-title", label: t("chat.sessionSharing.publicAccess") },
        note(
          "public-status",
          t(
            busy || !result
              ? "common.loading"
              : published
                ? "chat.sessionSharing.worldReadable"
                : "chat.sessionSharing.notPublic",
          ),
        ),
      );
      if (published) {
        entries.push({
          id: "public:copy",
          label: t("chat.sessionSharing.copyPublicLink"),
          closeOnSelect: false,
          disabled: busy,
        });
      }
      entries.push({
        id: published ? "public:disable" : "public:enable",
        label: t(
          published
            ? "chat.sessionSharing.disablePublicAccess"
            : "chat.sessionSharing.enablePublicAccess",
        ),
        disabled: publicShareDisabledReason !== undefined || busy || !result,
        title: publicShareDisabledReason,
      });
    }

    const people = projectChatSessionSharingRoster(props).filter((row) => !row.owner);
    const byInvitation = visibility === "shared" || visibility === "draft";
    if (
      props.membersAvailable !== false &&
      (!byInvitation || people.some((row) => row.invitedAccess))
    ) {
      entries.push(...memberEntries(props, people, busy));
    }
    const error = presentation.error();
    if (error) {
      entries.push(note("error", error, "error"));
    }
    return entries;
  });

  function memberEntries(
    props: ChatSessionSharingProps,
    people: readonly ChatSessionSharingRosterRow[],
    busy: boolean,
  ): readonly MenuEntry[] {
    const owner = props.state?.result?.owner ?? props.session?.owner?.actor;
    const matches = searchRoster(people, query());
    const entries: MenuEntry[] = [];
    if (owner) {
      const title = t("chat.sessionSharing.owner");
      entries.push(
        { kind: "heading", id: "owner-title", label: title },
        {
          kind: "group",
          id: "owner",
          class: "chat-pane__sharing-owner",
          items: [
            {
              kind: "content",
              id: "owner-person",
              content: {
                component: ChatSessionSharingPerson,
                inputs: {
                  person: { ...owner, id: owner.id ?? title },
                  owner: true,
                  compact: true,
                  ownerViewing: props.ownerViewing,
                  activity: props.personActivity,
                },
              },
            },
          ],
        },
      );
    }
    entries.push({
      kind: "heading",
      id: "members-title",
      label: t("chat.sessionSharing.permissions"),
    });
    if (people.length > 0) {
      entries.push({
        kind: "content",
        id: "members-search",
        content: { component: SessionMenuSearch, inputs: { search } },
      });
    }
    if (presentation.firstRead()) {
      entries.push({
        kind: "content",
        id: "members-loading",
        content: {
          component: ChatSessionSharingMembersLoading,
          inputs: { label: t("common.loading") },
        },
      });
      return entries;
    }
    for (const row of matches) {
      const { id } = row.identity;
      entries.push({
        kind: "group",
        id: `member:${id}`,
        class: "chat-pane__sharing-member",
        items: [
          {
            kind: "content",
            id: `person:${id}`,
            content: {
              component: ChatSessionSharingPerson,
              inputs: { person: row.identity, compact: true },
            },
          },
          row.fixed ? note(`fixed:${id}`, row.controlLabel, "fixed") : permissionRow(row, busy),
        ],
      });
    }
    if (matches.length === 0) {
      entries.push(
        note(
          "members-empty",
          t(people.length ? "sessionsView.noPeopleMatch" : "chat.sessionSharing.noPeople"),
          "empty",
        ),
      );
    }
    return entries;
  }

  const search = {
    get label() {
      return t("sessionsView.searchPeople");
    },
    query: query.asReadonly(),
    setQuery: (value: string) => query.set(value),
  };

  return { items, select: (value) => presentation.select(value) };
}

function note(id: string, text: string, kind?: "error" | "empty" | "fixed"): MenuEntry {
  return {
    kind: "content",
    id,
    content: { component: ChatSessionSharingNote, inputs: { text, kind: kind ?? "status" } },
  };
}
