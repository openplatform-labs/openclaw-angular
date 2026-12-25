import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ComposerMenuPerson } from "./menu-option";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionSharingEnglish);

/** One person per profile, although the text may name them more than once. */
const byProfile = (mentions: readonly HumanMention[]): HumanMention[] => [
  ...new Map(mentions.map((mention) => [mention.profileId, mention])).values(),
];

/** Who gets a notification for the draft. `label` is how the text writes the name. */
export type SelectedMention = ComposerMenuPerson & { readonly label: string };

/** Port of the list in ui/src/pages/chat/components/chat-composer-selected-mentions.tsx. */
export function resolveSelectedMentions(
  text: string,
  mentions: readonly HumanMention[],
  avatarUrls: ReadonlyMap<string, string>,
): readonly SelectedMention[] {
  return byProfile(mentions).map(({ profileId, start, end }) => {
    const label = text.slice(start, end);
    return {
      profileId,
      label,
      name: label.replace(/^@/u, ""),
      avatarUrl: avatarUrls.get(profileId),
    };
  });
}

export const sameSelectedMentions = (
  previous: readonly SelectedMention[],
  next: readonly SelectedMention[],
): boolean =>
  previous.length === next.length &&
  previous.every(
    (person, index) =>
      person.profileId === next[index]?.profileId &&
      person.label === next[index].label &&
      person.avatarUrl === next[index].avatarUrl,
  );

/**
 * How many of the names fit in one line together with "+N" for the rest. The first name always
 * stays, and `firstMaxWidth` is what it may take. `moreWidth` is the width of "+N" for all but one.
 */
export function fitMentions(
  widths: readonly number[],
  space: { readonly available: number; readonly gap: number; readonly moreWidth: number },
): { readonly visible: number; readonly firstMaxWidth: number } {
  const { available, gap, moreWidth } = space;
  const [first] = widths;
  if (first === undefined) {
    return { visible: 0, firstMaxWidth: available };
  }
  let visible = widths.length;
  if (widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1) > available) {
    visible = 1;
    let used = first;
    for (const width of widths.slice(1)) {
      if (used + gap + width + gap + moreWidth > available) {
        break;
      }
      used += gap + width;
      visible += 1;
    }
  }
  const more = visible === widths.length ? 0 : moreWidth + gap;
  return { visible, firstMaxWidth: Math.max(0, available - more) };
}

const LEVEL_TEXT = {
  read: "chat.composer.inviteRead",
  suggest: "chat.composer.inviteSuggest",
  send: "chat.composer.inviteSend",
} as const satisfies Record<SessionMemberPermissionLevel, string>;

/** What a person who is not in the session yet may do there once the message is sent. */
export interface MentionInvitation {
  readonly profileId: string;
  readonly text: string;
  /** The accessible name of the menu of levels. */
  readonly label: string;
  readonly level: SessionMemberPermissionLevel;
  readonly levelLabel: string;
  readonly levels: readonly {
    readonly level: SessionMemberPermissionLevel;
    readonly label: string;
    readonly checked: boolean;
  }[];
  select(level: SessionMemberPermissionLevel): void;
}

/** Port of ui/src/pages/chat/components/chat-invite-access.tsx. */
export function resolveMentionInvitations(
  text: string,
  mentions: readonly HumanMention[],
  options: ReadonlyMap<string, readonly SessionMemberPermissionLevel[]>,
  change: (mentions: readonly HumanMention[]) => void,
): readonly MentionInvitation[] {
  return byProfile(mentions.filter((mention) => mention.access)).map((mention) => {
    const { profileId, access = "read" } = mention;
    const name = text.slice(mention.start + 1, mention.end);
    const levels =
      options.get(profileId) ??
      (access === "read" ? (["read"] as const) : (["read", access] as const));
    return {
      profileId,
      text: t("chat.composer.inviteAs", { name }),
      label: t("chat.composer.inviteLevel", { name }),
      level: access,
      levelLabel: t(LEVEL_TEXT[access]),
      levels: levels.map((level) => ({
        level,
        label: t(LEVEL_TEXT[level]),
        checked: level === access,
      })),
      select(level) {
        if (levels.some((allowed) => allowed === level)) {
          change(
            mentions.map((entry) =>
              entry.profileId === profileId ? { ...entry, access: level } : entry,
            ),
          );
        }
      },
    };
  });
}
