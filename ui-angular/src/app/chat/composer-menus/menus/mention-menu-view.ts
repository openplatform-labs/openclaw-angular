import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { MAX_HUMAN_MENTIONS } from "@ui/lib/chat/human-mentions.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type {
  ComposerEmojiMenu,
  EmojiMenuState,
} from "@ui/pages/chat/components/chat-composer-emoji-state.ts";
import {
  mentionPersonStatus,
  type HumanMentionMenu,
  type HumanMentionMenuHost,
  type MentionMenuState,
} from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import {
  menuOption,
  plainName,
  type ComposerMenuList,
  type ComposerMenuOption,
} from "./menu-option";

registerEnglishCatalog(registerChatComposerEnglish);

export interface MentionMenuView extends ComposerMenuList {
  /** Why nobody can be chosen, or the name of the list. Announce it as a status. */
  readonly heading: string;
  /** The heading is an explanation that needs more than one line. */
  readonly wraps: boolean;
  /** Show rows without content. */
  readonly loading: boolean;
  readonly options: readonly ComposerMenuOption[];
  /** The last row: inviting someone who is not in the team yet. */
  readonly invite: ComposerMenuOption | null;
  /** Said below the rows when there are more people than the list has. */
  readonly truncated: string | null;
  /** Searches again after a failure, and gives the focus back to the text. */
  readonly retry: (() => void) | null;
}

/** Port of ui/src/pages/chat/components/chat-composer-mention-menu.tsx and its options. */
export function resolveMentionMenuView(
  menu: HumanMentionMenu,
  host: HumanMentionMenuHost,
): MentionMenuView | null {
  if (!menu.open) {
    return null;
  }
  const state: MentionMenuState = menu.state;
  const { search } = state;
  const { paneId } = host;
  const result = search?.kind === "ready" ? search.result : undefined;
  const error = search?.kind === "error" ? search.reason : null;
  const limited = host.getMentions().length >= MAX_HUMAN_MENTIONS;
  const loading = search?.kind === "loading";
  const message = limited
    ? t("chat.mentions.limit")
    : error
      ? t(`chat.mentions.${error}`)
      : !loading && !result?.users.length
        ? t("chat.mentions.empty")
        : null;
  const activeId = menu.activeId(paneId);
  const inviteId = paneDomId(paneId, "mention-option-invite");
  return {
    listboxId: paneDomId(paneId, "mention-menu-listbox"),
    label: t("chat.mentions.menu"),
    activeId,
    revision: search,
    heading: message ?? t("chat.mentions.menu"),
    wraps: !limited && (error === "accessDenied" || error === "profileUnavailable"),
    loading: !message && loading,
    options:
      message || !result
        ? []
        : result.users.map((person, index) =>
            menuOption({
              id: paneDomId(paneId, `mention-option-${index}`),
              active: index === state.index,
              icon: {
                kind: "person",
                person: {
                  profileId: person.profileId,
                  name: person.displayName,
                  avatarUrl: person.avatarUrl,
                },
              },
              name: plainName(person.displayName),
              description: mentionPersonStatus(person),
              select: () => menu.select(person, host),
              hover: () => menu.hover(index, person.profileId),
            }),
          ),
    invite:
      !limited && menu.canInviteNew(host)
        ? menuOption({
            id: inviteId,
            active: activeId === inviteId,
            icon: { kind: "icon", name: "userPlus" },
            name: plainName(t("chat.mentions.inviteNew")),
            select: () => menu.inviteNew(host),
            hover: () => menu.hoverInvite(),
          })
        : null,
    truncated: result?.truncated ? t("chat.mentions.truncated") : null,
    retry:
      error === "unavailable" && !limited
        ? () => {
            menu.retry();
            focusComposerInput(host.getTextarea(), { preventScroll: true });
          }
        : null,
  };
}

export interface EmojiMenuView extends ComposerMenuList {
  readonly options: readonly ComposerMenuOption[];
}

/** Port of ui/src/pages/chat/components/chat-composer-emoji.tsx and its options. */
export function resolveEmojiMenuView(
  menu: ComposerEmojiMenu,
  paneId: string,
  textarea: HTMLTextAreaElement | null,
): EmojiMenuView | null {
  if (!menu.open || !textarea || textarea.disabled || textarea.readOnly) {
    return null;
  }
  const { items, index: active }: EmojiMenuState = menu.state;
  return {
    listboxId: paneDomId(paneId, "emoji-menu-listbox"),
    label: t("chat.composer.emojiSuggestions"),
    activeId: menu.activeId(paneId),
    revision: items,
    options: items.map((name, index) =>
      menuOption({
        id: paneDomId(paneId, `emoji-option-${index}`),
        active: index === active,
        icon: { kind: "emoji", text: menu.emojiForShortcode(name) ?? "" },
        name: plainName(`:${name}:`),
        select: () => menu.select(textarea, index),
        hover: () => menu.hover(index),
      }),
    ),
  };
}
