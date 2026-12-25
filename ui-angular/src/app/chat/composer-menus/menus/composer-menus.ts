import { computed, DestroyRef, effect, inject, untracked, type Signal } from "@angular/core";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol";
import type { EnvironmentsListResult } from "@openclaw/gateway-protocol/schema/environments";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { normalizeChatSendShortcut } from "@ui/app/settings.ts";
import type { Overlay } from "@ui/components/overlay-lifecycle.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import {
  isChatControlCommand,
  isModelIndependentChatCommand,
  subscribeSlashCommands,
} from "@ui/lib/chat/commands.ts";
import { updateHumanMentions } from "@ui/lib/chat/human-mentions.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import {
  createComposerEmojiMenu,
  type EmojiMenuState,
} from "@ui/pages/chat/components/chat-composer-emoji-state.ts";
import {
  createHumanMentionMenu,
  type HumanMentionMenuHost,
} from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import { resolveComposerMenus } from "@ui/pages/chat/components/chat-composer-menus.ts";
import {
  createSkillMenu,
  isSkillMenuVisible,
  type SkillMenuHost,
  type SkillMenuState,
} from "@ui/pages/chat/components/chat-composer-skill-menu-state.ts";
import {
  createSlashMenu,
  type SlashMenuHost,
  type SlashMenuState,
} from "@ui/pages/chat/components/chat-composer-slash-menu-state.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { storeSignal } from "../../../core/state/store-signal";
import type { ChatGoalState } from "../../../pages/chat/composer-state";
import {
  resolveSlashArgumentOptions,
  type ComposerEditor,
  type ComposerMenuCause,
  type ComposerMenus,
  type SlashArgumentProps,
} from "../../composer/editor";
import {
  resolveEmojiMenuView,
  resolveMentionMenuView,
  type EmojiMenuView,
  type MentionMenuView,
} from "./mention-menu-view";
import { resolveMentionInvitations, type MentionInvitation } from "./selected-mentions";
import {
  resolveSkillMenuView,
  resolveSlashMenuView,
  type SkillMenuView,
  type SlashMenuView,
} from "./slash-menu-view";
import { resolveSlashMenuValues, type SlashMenuModel } from "./slash-menu-values";

/** What the menus read of the view model of a pane. `PaneChatProps` has all of it. */
export type ComposerMenuProps = Pick<
  ChatComposerProps,
  | "connected"
  | "canSend"
  | "modelRequiredReason"
  | "submitDisabledReason"
  | "canSteerNow"
  | "sendShortcut"
  | "gatewayClient"
  | "currentAgentId"
  | "mentionDirectory"
  | "registerHumanMentionAccess"
  | "onSlashIntent"
  | "getSkillCommands"
  | "onSlashCommand"
> &
  SlashArgumentProps;

export interface ComposerMenusOptions {
  readonly editor: ComposerEditor;
  readonly props: Signal<ComposerMenuProps>;
  /** Turns "/goal" into a goal draft. Left out where no goals can be written. */
  readonly activateCommand?: ChatGoalState["activateCommand"];
  /** The model control of the session, for the values next to /model and /think. */
  readonly model?: Signal<SlashMenuModel | undefined>;
}

/** At most one of the lists is not null, except that an invitation can stand above them. */
export interface ComposerMenuState extends ComposerMenus {
  readonly slash: Signal<SlashMenuView | null>;
  readonly skills: Signal<SkillMenuView | null>;
  readonly mentions: Signal<MentionMenuView | null>;
  readonly emoji: Signal<EmojiMenuView | null>;
  /** What the people in the draft who are not in the session yet will be able to do. */
  readonly invitations: Signal<readonly MentionInvitation[]>;
  /**
   * The permissions that each of these people can get, by profile, for `app-chat-invite-access`.
   * Null where nobody can be invited.
   */
  readonly inviteOptions: Signal<ReadonlyMap<
    string,
    readonly SessionMemberPermissionLevel[]
  > | null>;
  /** Writes other permissions into the draft, which keeps its text. */
  changeInvitations(mentions: readonly HumanMention[]): void;
  /** The user pressed outside the lists, or opened another menu. */
  dismiss(reason: "outside" | "escape"): void;
  /** The popup in which the emoji list is shown, next to the caret. */
  registerEmojiPopup(overlay: Overlay): () => void;
}

/**
 * The lists that open while someone writes: commands, skills, people and emoji. Registers itself
 * at the editor, whose keys and text changes drive them. The rules are those of ui/src; this is
 * the part of chat-composer-frame.ts and chat-composer.tsx that connects them to a composer.
 * Create it in the injection context of the editor.
 */
export function createComposerMenus(options: ComposerMenusOptions): ComposerMenuState {
  const { editor, props, activateCommand } = options;
  const { composer, dictation, paneId, scopeKey } = editor.options;
  const { element } = composer;
  const slash = createSlashMenu();
  const skill = createSkillMenu();
  const mention = createHumanMentionMenu();
  const emoji = createComposerEmojiMenu();
  const slashState: SlashMenuState = slash.state;
  const skillState: SkillMenuState = skill.state;
  const emojiState: EmojiMenuState = emoji.state;

  const getDraft = () => element.value ?? untracked(composer.draft);
  const getMentions = () => untracked(composer.mentions);
  const getTextarea = () => element.textarea;

  const skillHost = computed((): SkillMenuHost => {
    const { onSlashIntent, getSkillCommands } = props();
    return {
      paneId: paneId(),
      getDraft,
      commitDraft: editor.commitMenuDraft,
      getTextarea,
      refreshCommands: onSlashIntent,
      getSkillCommands,
    };
  });
  const slashHost = computed((): SlashMenuHost => {
    const current = props();
    const { connected, gatewayClient: client, currentAgentId: agentId, onSlashCommand } = current;
    return {
      ...skillHost(),
      deviceEnvironments:
        connected && client && agentId && hasOperatorAdminAccess(client.auth)
          ? async () =>
              (
                await client.request<EnvironmentsListResult>("environments.list", {
                  agentId,
                  includeProfiles: false,
                })
              ).environments
          : undefined,
      commitDraft: (next) => {
        const mentions = getMentions();
        editor.commitMenuDraft(
          next,
          mentions.length
            ? updateHumanMentions(untracked(composer.draft), next, [...mentions])
            : undefined,
        );
      },
      commandFilter: (command) => command.key !== "steer" || current.canSteerNow !== false,
      resolveArgOptions: (command) => resolveSlashArgumentOptions(command, current),
      runCommand: () => editor.submit.submit(untracked(composer.draft)),
      canRun: (inline, command, args = "") => {
        const text = () => (command ? `/${command.name} ${args}` : getDraft());
        return (
          current.canSend &&
          connected &&
          !(inline && !onSlashCommand) &&
          (!current.modelRequiredReason || isModelIndependentChatCommand(text())) &&
          (!current.submitDisabledReason || isChatControlCommand(text()))
        );
      },
      runInlineCommand: connected ? onSlashCommand : undefined,
      activateComposerMode: activateCommand && beginGoal,
    };
  });
  const mentionHost = computed((): HumanMentionMenuHost => ({
    paneId: paneId(),
    getDraft,
    getMentions,
    getTextarea,
    commitDraft: editor.commitMenuDraft,
  }));
  const directory = computed(() =>
    props().connected && editor.canCompose() && !editor.mentionsUnsupported()
      ? props().mentionDirectory
      : undefined,
  );

  /** A goal has no commands. A list left open would keep Escape and Enter from its text. */
  const resetCommands = () => {
    if (slashState.slashMenuOpen || slashState.pendingSkillPick !== null) {
      slash.reset();
    }
    if (skillState.skillMenuOpen) {
      skill.reset();
    }
  };
  const beginGoal = (...command: Parameters<ChatGoalState["activateCommand"]>) => {
    const begun = activateCommand?.(...command) ?? false;
    if (begun) {
      resetCommands();
    }
    return begun;
  };

  const updateEmoji = (
    textarea: HTMLTextAreaElement,
    commandsOpen = skillState.skillMenuOpen || slashState.slashMenuOpen,
  ) => emoji.update(textarea, !element.composing() && !commandsOpen && !mention.open);
  const updateCommands = (textarea: HTMLTextAreaElement) => {
    const { value, selectionStart } = textarea;
    const slashOpen = slash.update(value, slashHost());
    return skill.update(value, selectionStart, skillHost()) || slashOpen;
  };
  const update = (textarea: HTMLTextAreaElement, cause: ComposerMenuCause, goalMode: boolean) => {
    if (goalMode) {
      resetCommands();
      updateEmoji(textarea);
    } else if (cause === "caret-key") {
      mention.update(textarea);
      updateEmoji(textarea);
    } else if (cause === "selection") {
      mention.update(textarea);
      updateEmoji(textarea, updateCommands(textarea));
    } else {
      const commandsOpen = updateCommands(textarea);
      mention.update(textarea, cause === "typed-at" ? "trigger" : "input");
      updateEmoji(textarea, commandsOpen);
    }
  };

  const commandsVisible = computed(() => props().connected && editor.canCompose());
  const lists = computed(() =>
    resolveComposerMenus(paneId(), commandsVisible(), skillState, slashState, mention, emoji),
  );
  const values = computed(() => resolveSlashMenuValues(options.model?.()));
  const commandsChanged = storeSignal(
    { subscribe: (notify) => subscribeSlashCommands(notify) },
    () => undefined,
  );
  const commands = computed(
    () => {
      commandsChanged();
      return props().getSkillCommands?.() ?? [];
    },
    {
      equal: (left, right) =>
        left.length === right.length && left.every((command, index) => command === right[index]),
    },
  );

  effect(() => {
    const next = directory();
    untracked(() => mention.syncDirectory(next));
  });
  let listed: ReturnType<typeof commands> | undefined;
  effect(() => {
    const next = commands();
    const changed = listed !== undefined && listed !== next;
    listed = next;
    if (!changed) {
      return;
    }
    untracked(() => {
      const { textarea } = element;
      if (textarea && slashState.slashMenuOpen) {
        slash.update(textarea.value, slashHost());
      }
      if (textarea && skillState.skillMenuTarget) {
        skill.update(textarea.value, textarea.selectionStart, skillHost());
      }
    });
  });
  effect(() => {
    scopeKey();
    untracked(() => {
      slash.reset();
      emoji.close();
    });
  });
  effect(() => {
    const { slashMenuOpen, pendingSkillPick, slashMenuCommand } = slashState;
    if (
      (!commandsVisible() && (slashMenuOpen || pendingSkillPick !== null)) ||
      (props().modelSwitching && slashMenuCommand?.key === "think")
    ) {
      untracked(() => slash.reset());
    }
  });
  effect(() => {
    if (
      skillState.skillMenuOpen &&
      !skillState.skillCommandRefreshPending &&
      !(commandsVisible() && isSkillMenuVisible(skillState))
    ) {
      untracked(() => skill.reset());
    }
  });
  effect(() => {
    if (!editor.canCompose() || element.composing() || editor.locked()) {
      untracked(() => emoji.close());
    }
  });

  const register = computed(() => props().registerHumanMentionAccess);
  effect((onCleanup) => {
    const registerAccess = register();
    if (!registerAccess) {
      return;
    }
    let active = true;
    const access = mention.externalAccess(() =>
      untracked(() => {
        if (!active) {
          return undefined;
        }
        const writable =
          directory() !== undefined &&
          !element.composing() &&
          dictation?.snapshot().locksComposer !== true &&
          element.textarea?.isConnected === true;
        return { directory: directory(), host: writable ? mentionHost() : undefined };
      }),
    );
    const release = untracked(() => registerAccess(access));
    onCleanup(() => {
      active = false;
      release();
    });
  });

  const changeInvitations = (mentions: readonly HumanMention[]) => {
    editor.commitMenuDraft(untracked(editor.text.shown), mentions);
    focusComposerInput(getTextarea(), { preventScroll: true });
  };
  const menus: ComposerMenuState = {
    slash: computed(() =>
      lists().slashMenuVisible
        ? resolveSlashMenuView(slash, slashHost(), editor.text.shown(), values())
        : null,
    ),
    skills: computed(() =>
      lists().skillMenuVisible ? resolveSkillMenuView(skill, skillHost()) : null,
    ),
    mentions: computed(() => {
      composer.mentions();
      return resolveMentionMenuView(mention, mentionHost());
    }),
    emoji: computed(() => resolveEmojiMenuView(emoji, paneId(), element.current())),
    invitations: computed(() =>
      props().mentionDirectory?.inviteAccessAvailable
        ? resolveMentionInvitations(
            editor.text.shown(),
            composer.mentions(),
            mention.selectedInviteOptions,
            changeInvitations,
          )
        : [],
    ),
    inviteOptions: computed(() => {
      // The map changes together with the people in the draft.
      composer.mentions();
      return props().mentionDirectory?.inviteAccessAvailable
        ? new Map(mention.selectedInviteOptions)
        : null;
    }),
    changeInvitations,

    listbox: computed(() => {
      const { menuVisible, menuListboxId, activeMenuOptionId, activeMenuOptionLabel } = lists();
      return menuVisible
        ? {
            id: menuListboxId,
            activeOptionId: activeMenuOptionId,
            activeOptionLabel: activeMenuOptionLabel || null,
          }
        : null;
    }),
    ownsEscape: computed(
      () => skillState.skillMenuOpen || slashState.slashMenuOpen || mention.open,
    ),
    inserting: computed(() => slashState.pendingSkillPick !== null),
    avatarUrls: mention.selectedAvatarUrls,
    blocksSubmit: computed(
      () =>
        slashState.pendingSkillPick !== null ||
        (skillState.skillMenuOpen && skillState.skillCommandRefreshPending),
    ),

    inlineKeydown: (event) =>
      untracked(
        () => emoji.handleKeydown(event, paneId()) || mention.handleKeydown(event, mentionHost()),
      ),
    commandKeydown: (event) =>
      untracked(
        () =>
          skill.handleKeydown(event, skillHost()) ||
          slash.handleKeydown(event, slashHost(), normalizeChatSendShortcut(props().sendShortcut)),
      ),
    beforeInput: (event) => untracked(() => void emoji.complete(event, editor.canCompose())),
    keyup: (event) => untracked(() => void emoji.handleKeyup(event)),
    update: (textarea, cause, goalMode) => untracked(() => update(textarea, cause, goalMode)),
    close: (which) =>
      untracked(() => {
        if (which.mention) {
          mention.close();
        }
        if (which.emoji) {
          emoji.close();
        }
      }),
    reset: () =>
      untracked(() => {
        slash.reset();
        skill.reset();
      }),
    dismiss: (reason) =>
      untracked(() => {
        slash.dismiss(reason);
        skill.reset();
        mention.close();
        emoji.dismiss(getTextarea());
      }),
    registerEmojiPopup(overlay) {
      untracked(() => {
        emoji.popupRef(overlay);
        const { textarea } = element;
        if (textarea) {
          emoji.updatePresentation(textarea, emojiState.target?.start ?? null);
        }
      });
      return () => untracked(() => emoji.popupRef());
    },
  };
  const release = editor.registerMenus(menus);
  inject(DestroyRef).onDestroy(() => {
    release();
    slash.dispose();
    skill.dispose();
    mention.dispose();
    emoji.dispose();
  });
  return menus;
}
