import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol/schema/sessions-sharing";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import type { SessionMembersListEvidenceResult } from "@ui/api/types.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerSessionPeopleEnglish } from "@ui/i18n/locales/en-session-people.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  projectChatSessionToolGrants,
  type ChatSessionToolGrantRow,
} from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import type { ChatSessionSharingProps } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";

registerEnglishCatalog(registerChatSessionSharingEnglish);
registerEnglishCatalog(registerSessionPeopleEnglish);

/** One person in the list of permissions, the owner first. */
export type ChatSessionSharingRosterRow = {
  readonly identity: NonNullable<SessionMembersListEvidenceResult["owner"]>;
  readonly owner: boolean;
  /** There is nothing to choose. */
  readonly fixed: boolean;
  readonly level?: SessionMemberPermissionLevel;
  readonly options: readonly SessionMemberPermissionLevel[];
  readonly controlLabel: string;
  readonly disabledReason?: string;
  /** Invited by name, so that the access holds with every visibility. */
  readonly invitedAccess?: boolean;
  readonly toolGrants?: readonly ChatSessionToolGrantRow[];
};

export function chatSessionPermissionLabel(level: SessionMemberPermissionLevel): string {
  return t(
    level === "send"
      ? "chat.sessionSharing.canSend"
      : level === "suggest"
        ? "chat.sessionSharing.canSuggest"
        : "chat.sessionSharing.canRead",
  );
}

export const personName = ({ label, id }: { label?: string; id: string }) => label ?? id;

export function projectChatSessionSharingRoster(
  input: ChatSessionSharingProps,
): readonly ChatSessionSharingRosterRow[] {
  const { session, state } = input;
  const result = state?.result;
  const identities = new Map(result?.identities.map((identity) => [identity.id, identity]));
  const toolGrants = projectChatSessionToolGrants(result);
  const invitationOnly =
    session?.visibility !== "read-only" && session?.visibility !== "suggest";
  const rows = (result?.permissions ?? [])
    .flatMap((permission): ChatSessionSharingRosterRow[] => {
      const identity = identities.get(permission.identityId);
      const invitedAccess = permission.invitation === "member";
      if (
        !identity ||
        identity.id === result?.owner?.id ||
        permission.invitation === "available" ||
        (invitationOnly && !invitedAccess)
      ) {
        return [];
      }
      return [
        {
          identity,
          owner: false,
          fixed: permission.options.length < 2 || (invitedAccess && !input.onMemberAccessChange),
          level: permission.level,
          options: permission.options,
          invitedAccess,
          toolGrants: toolGrants.get(identity.id),
          controlLabel: chatSessionPermissionLabel(permission.level),
          disabledReason: state?.loading
            ? t("common.loading")
            : invitedAccess
              ? input.memberAccessDisabledReason
              : permission.level === "send"
                ? input.memberRemoveDisabledReason
                : input.memberAddDisabledReason,
        },
      ];
    })
    .toSorted((a, b) => personName(a.identity).localeCompare(personName(b.identity)));
  return result?.owner
    ? [
        {
          identity: result.owner,
          owner: true,
          fixed: true,
          options: [],
          controlLabel: t("chat.sessionSharing.owner"),
        },
        ...rows,
      ]
    : rows;
}

/** The people whose name, id or type has every word of the query. */
export function searchRoster(
  rows: readonly ChatSessionSharingRosterRow[],
  query: string,
  withType = true,
): readonly ChatSessionSharingRosterRow[] {
  const fold = (text: string) => foldSearchCase(text.toLocaleLowerCase()).normalize("NFC");
  const terms = fold(query.trim()).split(/\s+/u);
  return rows.filter(({ identity: { id, label = "", type } }) => {
    const text = fold(`${label} ${id} ${withType ? type : ""}`);
    return terms.every((term) => text.includes(term));
  });
}
