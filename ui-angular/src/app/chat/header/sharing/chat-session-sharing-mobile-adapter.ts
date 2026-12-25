import { computed, type Signal, untracked } from "@angular/core";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol/schema/sessions-sharing";
import type { SessionVisibility } from "@ui/api/types.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  canManageChatSessionSharing,
  type PreparedChatSessionSharing,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { allowedVisibilities, createChatSessionSharingPresentation } from "./sharing-presentation";
import { projectChatSessionSharingRoster, type ChatSessionSharingRosterRow } from "./sharing-roster";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionSharingEnglish);

/** What the row that leads to the sharing page shows. */
export interface ChatSessionSharingOptionsProps {
  readonly visibility: SessionVisibility;
  readonly publicShare: boolean;
  readonly openDisabledReason?: string;
  onOpen(): void;
}

export interface ChatSessionPublicLink {
  readonly enabled: boolean;
  readonly url?: string;
  readonly disabledReason?: string;
  readonly copyDisabledReason?: string;
  onChange(enabled: boolean): void;
  onCopy(): void;
}

export interface ChatSessionPermissions {
  /** Another object for every other session. A search ends with it. */
  readonly scope: object;
  readonly rows: readonly ChatSessionSharingRosterRow[];
  /** A change or a read is on its way. */
  readonly loading: boolean;
  readonly reading: boolean;
  /** Nobody can be shown yet. */
  readonly firstRead: boolean;
  readonly personActivity?: PersonActivityRouting;
  readonly toolGrantRevokeDisabledReason?: string;
  onPermissionChange(identityId: string, level: SessionMemberPermissionLevel): void;
  readonly onToolGrantRevoke?: (identityId: string, tool: string) => void;
  readonly onToolGrantsClear?: (identityId: string, tools: readonly string[]) => Promise<boolean>;
}

/** The sharing page on a phone. */
export interface ChatSessionSharingMobileProps {
  readonly visibility: SessionVisibility;
  readonly accessDisabledReason?: string;
  readonly error?: string;
  /** Missing when the gateway has no public links. */
  readonly publicLink?: ChatSessionPublicLink;
  /** Missing when there is nobody to give access to. */
  readonly permissions?: ChatSessionPermissions;
  onOpenAccess(): void;
}

/** The page with the kinds of access on a phone. */
export interface ChatSessionAccessMobileProps {
  readonly visibility: SessionVisibility;
  readonly allowedVisibilities: readonly SessionVisibility[];
  readonly pending: boolean;
  readonly disabledReason?: string;
  readonly error?: string;
  /** True when the change was made and this page still shows the same session. */
  onVisibilityChange(visibility: SessionVisibility): Promise<boolean>;
  onApplied(): void;
}

export interface ChatSessionSharingMobileAdapter {
  readonly available: Signal<boolean>;
  readonly options: Signal<ChatSessionSharingOptionsProps>;
  readonly sharing: Signal<ChatSessionSharingMobileProps>;
  readonly access: Signal<ChatSessionAccessMobileProps>;
  /** Asks for the people, before a page of these opens. */
  prepare(): void;
}

export interface ChatSessionSharingMobileNavigation {
  onOpenSharing(): void;
  onOpenAccess(): void;
  /** The access page did its work. */
  onApplied(): void;
  /** Identifies the access page that is open now. */
  accessTarget(): object | undefined;
}

/**
 * Sharing for the sheet of a phone. Port of
 * ui/src/pages/chat/components/chat-session-sharing-mobile-adapter.ts. Needs an injection context.
 */
export function createChatSessionSharingMobileAdapter(
  read: () => PreparedChatSessionSharing | null | undefined,
  navigation: ChatSessionSharingMobileNavigation,
): ChatSessionSharingMobileAdapter {
  const source = computed(read);
  const presentation = createChatSessionSharingPresentation(source);
  const visibility = computed(() => source()?.session.visibility ?? "shared");
  const result = computed(() => source()?.state?.result);
  const pending = computed(() => presentation.busy() || source()?.state?.loading === true);
  const unavailable = computed(() => {
    const current = source();
    if (!current) {
      return t("sessionsView.actionUnavailable");
    }
    return canManageChatSessionSharing(current.session)
      ? current.openDisabledReason
      : t("sessionsView.actionRequiresOwnership");
  });
  const accessReason = computed(() => unavailable() ?? source()?.visibilityDisabledReason);
  const rows = computed(() => {
    const current = source();
    const reason = unavailable();
    return current
      ? projectChatSessionSharingRoster(current).map((row) => ({
          ...row,
          disabledReason: row.disabledReason ?? reason,
        }))
      : [];
  });

  const prepare = () =>
    untracked(() => {
      if (!unavailable()) {
        source()?.onOpen();
      }
    });
  const select = (value: string) => untracked(() => void presentation.select(value));

  const publicLink = computed((): ChatSessionPublicLink => {
    const current = source();
    const enabled = Boolean(result()?.publicShare);
    const url = current?.state?.publicUrl;
    const wait = pending() ? t("common.loading") : undefined;
    const disabledReason =
      unavailable() ??
      current?.publicShareDisabledReason ??
      wait ??
      (result() ? undefined : t("sessionsView.actionUnavailable"));
    const copyDisabledReason =
      unavailable() ??
      wait ??
      (enabled && url && current
        ? undefined
        : t("chat.sessionSharing.linkUnavailable"));
    return {
      enabled,
      url,
      disabledReason,
      copyDisabledReason,
      onChange: (next) => {
        if (!disabledReason && next !== enabled) {
          select(next ? "public:enable" : "public:disable");
        }
      },
      onCopy: () => {
        if (!copyDisabledReason) {
          select("public:copy");
        }
      },
    };
  });

  const permissions = computed((): ChatSessionPermissions => {
    const current = source();
    const toolGrantRevokeDisabledReason =
      unavailable() ?? current?.toolGrantRevokeDisabledReason;
    return {
      scope: presentation.scope(),
      rows: rows(),
      loading: pending(),
      reading: presentation.reading(),
      firstRead: presentation.firstRead(),
      personActivity: current?.personActivity,
      toolGrantRevokeDisabledReason,
      onPermissionChange: (identityId, level) => {
        const row = untracked(rows).find((candidate) => candidate.identity.id === identityId);
        if (
          row &&
          !untracked(unavailable) &&
          !row.fixed &&
          !row.disabledReason &&
          row.level !== level &&
          row.options.includes(level)
        ) {
          select(`permission:${level}:${identityId}`);
        }
      },
      onToolGrantRevoke: current?.onToolGrantRevoke
        ? (identityId, tool) => {
            if (!toolGrantRevokeDisabledReason && !untracked(pending)) {
              select(`tool-grant:${identityId}\0${tool}`);
            }
          }
        : undefined,
      onToolGrantsClear: current?.onToolGrantsClear,
    };
  });
  const showPermissions = computed(() => {
    const current = source();
    const state = current?.state;
    const byInvitation = visibility() === "shared" || visibility() === "draft";
    return (
      current !== undefined &&
      current !== null &&
      (!byInvitation || rows().some((row) => row.invitedAccess)) &&
      current.membersAvailable !== false &&
      (!state?.error || state.result !== undefined) &&
      (!state?.result || state.read !== undefined || Boolean(state.error) || rows().length > 0)
    );
  });

  return {
    available: computed(() => {
      const session = source()?.session;
      return session !== undefined && canManageChatSessionSharing(session);
    }),
    prepare,
    options: computed(() => ({
      visibility: visibility(),
      publicShare: publicLink().enabled,
      openDisabledReason: unavailable(),
      onOpen: () => {
        if (!untracked(unavailable)) {
          prepare();
          navigation.onOpenSharing();
        }
      },
    })),
    sharing: computed(() => ({
      visibility: visibility(),
      accessDisabledReason: accessReason(),
      error: presentation.error(),
      publicLink: source()?.onPublicShareChange ? publicLink() : undefined,
      permissions: showPermissions() ? permissions() : undefined,
      onOpenAccess: () => {
        if (!untracked(accessReason)) {
          navigation.onOpenAccess();
        }
      },
    })),
    access: computed(() => {
      const current = source();
      return {
        visibility: visibility(),
        allowedVisibilities: current ? allowedVisibilities(current) : [visibility()],
        pending: pending(),
        disabledReason: accessReason(),
        error: presentation.error(),
        onVisibilityChange: async (value) => {
          const session = untracked(source)?.session;
          const target = navigation.accessTarget();
          if (!session || !target || untracked(accessReason) || untracked(pending)) {
            return false;
          }
          const outcome = await presentation.select(`visibility:${value}`);
          const latest = untracked(source)?.session;
          return (
            outcome?.status === "success" &&
            navigation.accessTarget() === target &&
            latest?.key === session.key &&
            latest.sessionId === session.sessionId
          );
        },
        onApplied: () => navigation.onApplied(),
      };
    }),
  };
}
