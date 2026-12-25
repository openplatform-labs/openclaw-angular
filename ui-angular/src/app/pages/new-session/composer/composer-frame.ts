import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { keepMobileReturnNative } from "@ui/lib/browser-platform.ts";
import { updateHumanMentions } from "@ui/lib/chat/human-mentions.ts";
import { syncComposerInput } from "@ui/lib/composer-input.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveChatAttachmentLimits } from "@ui/pages/chat/components/chat-attachment-admission.ts";
import { createChatAttachmentDropHandlers } from "@ui/pages/chat/components/chat-attachments.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { HumanMentionMenuHost } from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import { resolveComposerMenus } from "@ui/pages/chat/components/chat-composer-menus.ts";
import type { SkillMenuHost } from "@ui/pages/chat/components/chat-composer-skill-menu-state.ts";
import type { SlashMenuHost } from "@ui/pages/chat/components/chat-composer-slash-menu-state.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import type { NewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import { resolveNewSessionMentionDirectory } from "@ui/pages/new-session/mention-directory.ts";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Prefix of every element id in this composer. */
export const NEW_SESSION_PANE_ID = "new-session";

export type NewSessionComposerFrame = ReturnType<typeof prepareNewSessionComposer>;

/** Starts the session with what is written. Not while a picked skill is still being added. */
export function submitNewSession(
  options: Pick<NewSessionComposerOptions, "onSubmit" | "onBackgroundSubmit">,
  textarea: NewSessionComposerTextarea,
  background = false,
): void {
  if (textarea.slashMenu.state.pendingSkillPick) {
    return;
  }
  textarea.emojiMenu.close();
  textarea.mentionMenu.close();
  textarea.skillMenu.reset();
  textarea.slashMenu.reset();
  if (background) {
    options.onBackgroundSubmit?.();
  } else {
    options.onSubmit();
  }
}

/**
 * Everything the composer derives from one state of its draft: `prepareComposer` of ui/src. `live`
 * reads the present state, for what outlasts this one: a file may take long to read.
 */
export function prepareNewSessionComposer(
  options: NewSessionComposerOptions,
  textarea: NewSessionComposerTextarea,
  live: () => NewSessionComposerOptions = () => options,
) {
  const { attachmentDraft, context, nativeTerminal } = options;
  const { readSignal } = attachmentDraft.reads;
  const gateway = context?.gateway;
  const commandClient = nativeTerminal ? null : (gateway?.snapshot.client ?? null);
  const { skillMenu, slashMenu, mentionMenu, emojiMenu } = textarea;
  const isLocked = (current: NewSessionComposerOptions) =>
    current.submitting || current.messageLocked === true || current.dictationActive === true;
  const composerLocked = isLocked(options);

  // The menus set the caret in a microtask, before the next render. The text area has the text by
  // then, so that the editor of the chips never sees the new people with the old text.
  const commitDraft: NewSessionComposerOptions["onInput"] = (...draft) => {
    options.onInput(...draft);
    const element = textarea.getTextarea();
    const { message } = live();
    if (element && message === draft[0] && element.value !== message) {
      element.value = message;
      syncComposerInput(element);
    }
  };
  const skillMenuHost: SkillMenuHost = {
    paneId: NEW_SESSION_PANE_ID,
    getDraft: () => textarea.getTextarea()?.value ?? options.message,
    commitDraft,
    getTextarea: textarea.getTextarea,
    refreshCommands: commandClient ? () => textarea.refreshSkillCommands(commandClient) : undefined,
  };
  const slashMenuHost: SlashMenuHost = {
    ...skillMenuHost,
    deviceEnvironments: options.deviceEnvironments,
    commitDraft: (next) => {
      const mentions = options.getMentions?.() ?? options.mentions;
      commitDraft(
        next,
        mentions?.length ? updateHumanMentions(options.message, next, mentions) : undefined,
      );
    },
    resolveArgOptions: (command) => command.argOptions ?? [],
    runCommand: () => submitNewSession(options, textarea),
    canRun: (inline) => !inline,
    commandFilter: (command) => command.executeLocal !== true,
  };
  const mentionMenuHost: HumanMentionMenuHost = {
    paneId: skillMenuHost.paneId,
    getDraft: skillMenuHost.getDraft,
    getTextarea: skillMenuHost.getTextarea,
    getMentions: () => options.getMentions?.() ?? options.mentions ?? [],
    commitDraft,
  };

  const handleComposerKeydown = (event: KeyboardEvent) => {
    if (
      keepMobileReturnNative(event) ||
      composerLocked ||
      textarea.composing ||
      isComposingKeyboardEvent(event)
    ) {
      return;
    }
    if (
      emojiMenu.handleKeydown(event, NEW_SESSION_PANE_ID) ||
      mentionMenu.handleKeydown(event, mentionMenuHost) ||
      skillMenu.handleKeydown(event, skillMenuHost) ||
      slashMenu.handleKeydown(event, slashMenuHost) ||
      event.key !== "Enter"
    ) {
      return;
    }
    const withModifier = event.metaKey || event.ctrlKey;
    const background = Boolean(
      !event.altKey &&
      withModifier &&
      (event.shiftKey || !options.requiresModifier) &&
      options.onBackgroundSubmit,
    );
    if (!background && (event.shiftKey || (options.requiresModifier && !withModifier))) {
      return;
    }
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    // A blocked submit is still tried: it explains what is missing.
    if (options.canSubmit || options.submitDisabledReason !== undefined) {
      event.preventDefault();
      submitNewSession(options, textarea, background);
    }
  };

  const updateEmojiMenu = (
    target: HTMLTextAreaElement,
    commandsOpen = skillMenu.state.skillMenuOpen || slashMenu.state.slashMenuOpen,
  ) => {
    emojiMenu.update(
      target,
      !composerLocked &&
        !nativeTerminal &&
        !textarea.composing &&
        !commandsOpen &&
        !mentionMenu.open,
    );
  };
  const updateMenus = (
    target: HTMLTextAreaElement,
    event?: Pick<InputEvent, "inputType" | "data" | "isComposing">,
  ) => {
    if (nativeTerminal || textarea.composing || event?.isComposing) {
      emojiMenu.close();
      return;
    }
    const slashOpen = slashMenu.update(target.value, slashMenuHost);
    const skillOpen = skillMenu.update(target.value, target.selectionStart, skillMenuHost);
    if (event?.inputType === "insertFromPaste" || event?.inputType === "insertFromDrop") {
      mentionMenu.close();
    } else {
      const typedAt = event?.inputType === "insertText" && event.data?.includes("@") === true;
      mentionMenu.update(target, !event ? "selection" : typedAt ? "trigger" : "input");
    }
    updateEmojiMenu(target, slashOpen || skillOpen);
  };
  /** The caret moved. Keys only move it inside the text, so they open no command menu. */
  const handleSelect = (event: Event) => {
    const target = event.currentTarget;
    if (!(target instanceof HTMLTextAreaElement)) {
      return;
    }
    if (event.type === "keyup") {
      mentionMenu.update(target);
      updateEmojiMenu(target);
    } else {
      updateMenus(target);
    }
  };

  const attachmentProps = {
    attachmentReads: attachmentDraft.reads,
    attachmentLimits: resolveChatAttachmentLimits(gateway?.snapshot.hello?.policy),
    uploadConfig: context?.config,
    attachments: attachmentDraft.attachments,
    get disabled() {
      return isLocked(live());
    },
    getAttachments: () => attachmentDraft.attachments,
    draft: options.message,
    getDraft: () => live().message,
    onAttachmentsChange: (attachments: typeof attachmentDraft.attachments) => {
      const { submitting, messageLocked } = live();
      if (!submitting && !messageLocked) {
        attachmentDraft.replace(attachments);
      }
    },
    onDraftChange: options.onInput,
    onPendingReadsChange: (delta: 1 | -1) => attachmentDraft.reads.updatePending(readSignal, delta),
    onOpenImage: options.onOpenImage,
    onOpenSidebar: options.onOpenSidebar,
    readSignal,
  };

  const menus = resolveComposerMenus(
    NEW_SESSION_PANE_ID,
    !nativeTerminal && !composerLocked,
    skillMenu.state,
    slashMenu.state,
    mentionMenu,
    emojiMenu,
  );
  const shortcuts = [
    ...(options.requiresModifier ? [] : ["Enter"]),
    "Control+Enter",
    "Meta+Enter",
    ...(options.onBackgroundSubmit ? ["Control+Shift+Enter", "Meta+Shift+Enter"] : []),
  ];
  return {
    ...menus,
    menuAnnouncementId: paneDomId(NEW_SESSION_PANE_ID, "active-menu-announcement"),
    attachmentProps,
    attachmentDropHandlers: createChatAttachmentDropHandlers({
      ...attachmentProps,
      canCompose: !composerLocked && !nativeTerminal,
    }),
    commandClient,
    mentionDirectory: composerLocked ? undefined : resolveNewSessionMentionDirectory(options),
    composerLocked,
    /** While someone dictates, the draft with the words that are not final yet. */
    visibleMessage: options.dictationPreview ?? options.message,
    messageLabel: t(
      nativeTerminal ? "newSession.nativeTerminalPrompt" : "newSession.messagePlaceholder",
    ),
    keyShortcuts: shortcuts.join(" "),
    skillMenuHost,
    slashMenuHost,
    mentionMenuHost,
    handleComposerKeydown,
    handleSelect,
    updateMenus,
  };
}
