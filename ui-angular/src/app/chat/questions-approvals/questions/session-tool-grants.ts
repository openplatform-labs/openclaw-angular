import { computed, signal, untracked, type Signal } from "@angular/core";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatSessionToolGrantRow } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";

registerEnglishCatalog(registerChatSessionSharingEnglish);

/** `toolGrantActions` of `SessionSharing` has the actions and the reason. */
export interface SessionToolGrantsProps {
  readonly person: string;
  readonly name: string;
  readonly grants: readonly ChatSessionToolGrantRow[];
  readonly disabledReason?: string;
  readonly onRevoke?: (tool: string) => void;
  readonly onClearGrants?: (tools: readonly string[]) => Promise<boolean>;
}

export interface SessionToolGrantsView {
  readonly heading: string;
  readonly rows: readonly {
    readonly tool: string;
    readonly by: string;
    readonly revoke:
      | {
          readonly text: string;
          readonly label: string;
          readonly disabled: boolean;
          /** The reason, for the tooltip. */
          readonly reason: string | undefined;
        }
      | undefined;
  }[];
  readonly makePermanent: { readonly text: string; readonly label: string } | undefined;
}

export interface SessionToolGrants {
  readonly view: Signal<SessionToolGrantsView>;
  revoke(tool: string): void;
  /** Asks for the dialog that adds the tools to a role. */
  makePermanent(): void;
  /** What that dialog is about. Null while it is closed. */
  readonly permanent: Signal<{
    readonly person: string;
    readonly tools: readonly string[];
    readonly clear: (tools: readonly string[]) => Promise<boolean>;
  } | null>;
  closePermanent(): void;
}

/**
 * The tools that one person may use in one session. Port of
 * ui/src/pages/chat/components/chat-session-tool-grants.tsx.
 */
export function createSessionToolGrants(props: Signal<SessionToolGrantsProps>): SessionToolGrants {
  const chosen = signal<readonly string[] | null>(null);
  const permanentTools = computed(() =>
    props()
      .grants.filter((grant) => grant.permanent)
      .map((grant) => grant.tool),
  );
  return {
    view: computed(() => {
      const { name, grants, disabledReason, onRevoke, onClearGrants } = props();
      return {
        heading: t("chat.sessionSharing.toolGrantsHeading"),
        rows: grants.map(({ tool, grantedBy, revocable }) => ({
          tool,
          by: t("chat.sessionSharing.toolGrantBy", { name: grantedBy }),
          revoke:
            onRevoke && revocable
              ? {
                  text: t("chat.sessionSharing.revokeToolGrant"),
                  label: t("chat.sessionSharing.revokeToolGrantLabel", { tool, name }),
                  disabled: Boolean(disabledReason),
                  reason: disabledReason || undefined,
                }
              : undefined,
        })),
        makePermanent:
          onClearGrants && permanentTools().length > 0
            ? {
                text: t("chat.sessionSharing.makeToolGrantsPermanent"),
                label: t("chat.sessionSharing.makeToolGrantsPermanentLabel", { name }),
              }
            : undefined,
      };
    }),
    revoke(tool) {
      const { grants, disabledReason, onRevoke } = untracked(props);
      if (!disabledReason && grants.some((grant) => grant.tool === tool && grant.revocable)) {
        onRevoke?.(tool);
      }
    },
    makePermanent: () => chosen.set(untracked(permanentTools)),
    permanent: computed(() => {
      const tools = chosen();
      const { person, onClearGrants } = props();
      return tools && onClearGrants
        ? {
            person,
            tools,
            clear: (cleared) => untracked(props).onClearGrants?.(cleared) ?? Promise.resolve(false),
          }
        : null;
    }),
    closePermanent: () => chosen.set(null),
  };
}
