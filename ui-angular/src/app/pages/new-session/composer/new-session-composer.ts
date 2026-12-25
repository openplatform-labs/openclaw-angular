import {
  afterNextRender,
  ApplicationRef,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  lobsterPetSeed,
  resolveLobsterPetMode,
  resolveLobsterRunOutcome,
  type LobsterPetProps,
} from "@ui/components/lobster-pet-contract.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { updateHumanMentions } from "@ui/lib/chat/human-mentions.ts";
import {
  composerInputHasFocus,
  focusComposerInput,
  syncComposerInput,
} from "@ui/lib/composer-input.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  createChatAttachmentInputHandle,
  type ChatAttachmentInputHandle,
} from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import { handleChatAttachmentPaste } from "@ui/pages/chat/components/chat-attachments.ts";
import {
  adjustTextareaHeight,
  handleTextareaOverflowInteraction,
  handleTextareaOverflowScroll,
} from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { ChatComposerPlusMenuProps } from "@ui/pages/chat/components/chat-composer-plus-menu.types.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import type { NewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import { ownerSignal } from "../../chat/route-page/owner-signal";
import {
  prepareNewSessionComposer,
  submitNewSession,
  type NewSessionComposerFrame,
} from "./composer-frame";
import { createComposerPlaceholder } from "./composer-placeholder";
import type { ComposerEmojiMenu } from "./menus/emoji-menu";
import type { HumanMentionMenu } from "./menus/mention-menu";
import type { SkillMenu } from "./menus/skill-menu";
import type { SlashMenu } from "./menus/slash-menu";
import { resolveStartControl, type StartControl } from "./start-control";

/**
 * Shows mentions and links in the draft as tokens, in an editor over the text area. The composer
 * works without it.
 */
export type ReferenceEditorBinding = (
  textarea: HTMLTextAreaElement,
  getMentions: () => readonly HumanMention[],
  avatarUrls: ReadonlyMap<string, string>,
) => () => void;

/** Attributes of the text area. Its text is written by the composer. */
export type ComposerInputAttributes = {
  readonly disabled: boolean;
  readonly readOnly: boolean;
  /** Also drawn as `.agent-chat__composer-placeholder`. */
  readonly placeholder: string;
  readonly ariaLabel: string;
  readonly ariaKeyShortcuts: string | null;
  readonly ariaControls: string | null;
  readonly ariaHasPopup: "listbox" | null;
  readonly ariaActiveDescendant: string | null;
  readonly ariaDescribedBy: string;
  /** Names the active option for screen readers, in the element `ariaDescribedBy` refers to. */
  readonly activeOption: string | null;
  /** `data-composer-mentions`, which the token editor watches. */
  readonly mentions: string;
};

export type ComposerInviteAccess = {
  readonly text: string;
  readonly mentions: readonly HumanMention[];
  /** Access that can be given, by the mention that was picked in the menu. */
  readonly options: NewSessionComposerTextarea["mentionMenu"]["selectedInviteOptions"];
  change(mentions: readonly HumanMention[]): void;
};

export type NewSessionComposerPet = Omit<LobsterPetProps, "composerElements">;

/** The menus over the text. Pass them the matching host of `frame`. */
export type ComposerMenus = {
  readonly slash: SlashMenu;
  readonly skill: SkillMenu;
  readonly mention: HumanMentionMenu;
  readonly emoji: ComposerEmojiMenu;
};

export type NewSessionComposer = {
  /** With the text as it is now, which may be newer than the page. */
  readonly options: Signal<NewSessionComposerOptions>;
  readonly frame: Signal<NewSessionComposerFrame>;
  readonly menus: Signal<ComposerMenus>;
  readonly input: Signal<ComposerInputAttributes>;
  /** Another key needs a new text area: the undo history belongs to one draft. */
  readonly inputKey: Signal<string>;
  /** Connects the text area. Call the result when it leaves. */
  attachInput(textarea: HTMLTextAreaElement): () => void;
  /** Connects the element around the composer, for dropped files. */
  attachShell(element: HTMLElement): () => void;
  /** A click outside, or Escape, closes the menus that belong to the text. */
  dismissMenus(reason: "outside" | "escape"): void;
  /** Hidden file inputs, shared by the menu and the buttons. */
  readonly attachmentInputs: ChatAttachmentInputHandle;
  /** Undefined for a terminal program, which takes no files or tools from here. */
  readonly plusMenu: Signal<ChatComposerPlusMenuProps | undefined>;
  readonly start: Signal<StartControl>;
  /** Pointer down on the start button: says what is missing when it is disabled. */
  startPressed(event: PointerEvent): void;
  submit(): void;
  /** For mentioned people who have no access yet. */
  readonly inviteAccess: Signal<ComposerInviteAccess | null>;
  readonly pet: Signal<NewSessionComposerPet>;
};

type InputFieldEvent<E extends Event> = E & { readonly currentTarget: HTMLTextAreaElement };

const isFieldEvent = <E extends Event>(event: E): event is InputFieldEvent<E> =>
  event.currentTarget instanceof HTMLTextAreaElement;

/** For an input event that a script or an extension sent without saying what was typed. */
const UNKNOWN_INPUT = { inputType: "", data: null, isComposing: false };

/**
 * The composer of a new session without its markup. `textarea` belongs to the draft and outlasts
 * this component. Call it in an injection context.
 */
export function createNewSessionComposer(options: {
  readonly options: () => NewSessionComposerOptions;
  readonly textarea: () => NewSessionComposerTextarea;
  readonly referenceEditor?: ReferenceEditorBinding;
}): NewSessionComposer {
  const injector = inject(Injector);
  const application = inject(ApplicationRef);
  const textarea = computed(options.textarea);
  const menus = computed<ComposerMenus>(() => {
    const { slashMenu, skillMenu, mentionMenu, emojiMenu } = textarea();
    return { slash: slashMenu, skill: skillMenu, mention: mentionMenu, emoji: emojiMenu };
  });
  const base = computed(options.options, { equal: () => false });
  const draftSource = ownerSignal(() => base().draftSource);
  const current = computed<NewSessionComposerOptions>(
    () => {
      const draft = draftSource()?.read();
      return draft ? { ...base(), message: draft.draft, mentions: draft.mentions } : base();
    },
    { equal: () => false },
  );
  const live = () => untracked(current);
  /** `composing` and the open menu are plain fields of the text area. */
  const revision = signal(0);
  const changed = () => {
    revision.update((count) => count + 1);
    live().onChange();
  };
  const frame = computed(() => {
    revision();
    return prepareNewSessionComposer(current(), textarea(), live);
  });
  const liveFrame = () => untracked(frame);

  const hasPendingSkill = () => menus().slash.state.pendingSkillPick !== null;

  const field = signal<HTMLTextAreaElement | undefined>(undefined);
  const inputKey = computed(() => current().draftOwnerKey);
  const inputState = computed(() => ({ textarea: field(), message: frame().visibleMessage }));
  const placeholder = createComposerPlaceholder(current, () => textarea().getTextarea());

  effect(() => {
    const { textarea: element, message } = inputState();
    const control = textarea();
    untracked(() => {
      control.syncDraft(message);
      if (element && element.value !== message) {
        element.value = message;
        syncComposerInput(element);
      }
    });
  });

  effect(() => {
    const { commandClient, mentionDirectory, composerLocked } = frame();
    const { agentId, commandProjectId, draftOwnerKey, nativeTerminal } = current();
    const control = textarea();
    untracked(() => {
      control.syncSkillCommandOwner(commandClient, { agentId, draftOwnerKey, commandProjectId });
      control.mentionMenu.syncDirectory(mentionDirectory);
      if (composerLocked || nativeTerminal || control.composing) {
        control.emojiMenu.close();
      }
    });
  });

  // The next text area gets the focus that the replaced one had.
  let restoreFocus = false;
  let lastKey: string | undefined;
  effect(() => {
    const key = inputKey();
    if (lastKey !== undefined && key !== lastKey) {
      restoreFocus = composerInputHasFocus(untracked(field));
    }
    lastKey = key;
  });

  const onInput = (event: InputFieldEvent<Event>) => {
    const target = event.currentTarget;
    handleTextareaOverflowInteraction(event);
    const { dictationActive, message, onInput: commit } = live();
    if (dictationActive) {
      return;
    }
    const control = untracked(textarea);
    adjustTextareaHeight(target, { nativeInput: true });
    const { mentionMenuHost, updateMenus } = liveFrame();
    const mentions = mentionMenuHost.getMentions();
    const next = updateHumanMentions(message, target.value, mentions, control.mentionInput);
    commit(target.value, mentions.length || next.length ? next : undefined);
    control.mentionInput = undefined;
    updateMenus(target, event instanceof InputEvent ? event : UNKNOWN_INPUT);
  };

  const onKeyup = (event: InputFieldEvent<KeyboardEvent>) => {
    clearCompositionEnd(event);
    untracked(textarea).emojiMenu.handleKeyup(event);
    if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
      liveFrame().handleSelect(event);
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    const { nativeTerminal, onUnsupportedAttachment } = live();
    const { attachmentProps, composerLocked } = liveFrame();
    if (nativeTerminal && event.clipboardData?.files.length) {
      event.preventDefault();
      onUnsupportedAttachment?.();
    } else if (!composerLocked && !nativeTerminal) {
      handleChatAttachmentPaste(event, attachmentProps);
    }
  };

  const attachInput = (element: HTMLTextAreaElement): (() => void) => {
    const control = untracked(textarea);
    const getMentions = () => live().getMentions?.() ?? live().mentions ?? [];
    const select = (event: Event) => liveFrame().handleSelect(event);
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: InputFieldEvent<HTMLElementEventMap[K]>) => void,
    ) =>
      listen(element, type, (event: HTMLElementEventMap[K]) => {
        if (isFieldEvent(event)) {
          handler(event);
        }
      });
    // The token editor listens first, as it may take an event for itself.
    const stopEditor = options.referenceEditor?.(
      element,
      getMentions,
      control.mentionMenu.selectedAvatarUrls,
    );
    const stops = [
      on("input", onInput),
      on("beforeinput", (event) => {
        handleTextareaOverflowInteraction(event);
        control.mentionInput = {
          value: element.value,
          start: element.selectionStart,
          end: element.selectionEnd,
          inputType: event.inputType,
        };
        control.emojiMenu.complete(
          event,
          !liveFrame().composerLocked && !live().nativeTerminal && !control.composing,
        );
      }),
      on("scroll", handleTextareaOverflowScroll),
      on("wheel", handleTextareaOverflowInteraction),
      on("pointerdown", handleTextareaOverflowInteraction),
      on("select", select),
      on("focus", select),
      on("pointerup", select),
      on("keyup", onKeyup),
      on("blur", (event) => {
        handleTextareaOverflowInteraction(event);
        clearCompositionEnd(event);
        control.composing = false;
        control.emojiMenu.close();
      }),
      on("compositionstart", (event) => {
        handleTextareaOverflowInteraction(event);
        control.composing = true;
        control.emojiMenu.close();
        control.mentionMenu.close();
        changed();
      }),
      on("compositionend", (event) => {
        recordCompositionEnd(event);
        control.composing = false;
        liveFrame().updateMenus(element);
      }),
      on("keydown", (event) => {
        handleTextareaOverflowInteraction(event);
        // The page says through an input whether the draft can start. Someone who types fast presses
        // Enter before that input has followed the text.
        if (event.key === "Enter") {
          application.tick();
        }
        liveFrame().handleComposerKeydown(event);
      }),
      on("paste", onPaste),
    ];
    field.set(element);
    control.ref(element);
    if (restoreFocus) {
      restoreFocus = false;
      // The element may enter the document only with the rest of this render.
      afterNextRender(
        () => {
          const { activeElement, body } = element.ownerDocument;
          if (untracked(field) === element && (!activeElement || activeElement === body)) {
            focusComposerInput(element, { preventScroll: true });
          }
        },
        { injector },
      );
    }
    return () => {
      for (const stop of stops) {
        stop();
      }
      stopEditor?.();
      if (untracked(field) === element) {
        field.set(undefined);
      }
      if (control.getTextarea() === element) {
        control.ref();
      }
    };
  };

  const attachShell = (element: HTMLElement): (() => void) => {
    const handlers = () => liveFrame().attachmentDropHandlers;
    const stops = [
      listen(element, "drop", (event) => {
        const { nativeTerminal, onUnsupportedAttachment } = live();
        if (nativeTerminal && event.dataTransfer?.files.length) {
          event.preventDefault();
          onUnsupportedAttachment?.();
        } else {
          handlers().onDrop(event);
        }
      }),
      listen(element, "dragenter", (event) => handlers().onDragenter(event)),
      listen(element, "dragleave", (event) => handlers().onDragleave(event)),
      listen(element, "dragover", (event) => handlers().onDragover(event)),
    ];
    return () => stops.forEach((stop) => stop());
  };

  const attachmentInputs = createChatAttachmentInputHandle();
  const plusMenu = computed<ChatComposerPlusMenuProps | undefined>(() => {
    const { nativeTerminal, submitting, messageLocked, capabilityMenu, toolOverrides } = current();
    if (nativeTerminal) {
      return undefined;
    }
    const control = textarea();
    return {
      attachments: frame().attachmentProps,
      inputHandle: attachmentInputs,
      capabilityMenu,
      disabled: submitting || messageLocked === true,
      open: control.capabilityMenuOpen,
      view: control.capabilityMenuView,
      toolOverrides,
      onOpenChange: (open) => {
        control.capabilityMenuOpen = open;
        if (!open) {
          control.capabilityMenuView = "root";
        }
        changed();
      },
      onViewChange: (view) => {
        control.capabilityMenuView = view;
        changed();
      },
    };
  });

  const submit = () => submitNewSession(live(), untracked(textarea));
  inject(DestroyRef).onDestroy(() => field.set(undefined));

  return {
    options: current,
    frame,
    menus,
    inputKey,
    input: computed(() => {
      const state = frame();
      const { submitting, messageLocked, dictationActive, mentions } = current();
      return {
        disabled: submitting || messageLocked === true,
        readOnly: dictationActive === true,
        placeholder: placeholder(),
        ariaLabel: state.messageLabel,
        ariaKeyShortcuts: isMobileBrowserPlatform() ? null : state.keyShortcuts,
        ariaControls: state.menuVisible ? state.menuListboxId : null,
        ariaHasPopup: state.menuVisible ? "listbox" : null,
        ariaActiveDescendant: state.activeMenuOptionId ?? null,
        ariaDescribedBy: state.menuAnnouncementId,
        activeOption: state.activeMenuOptionLabel ?? null,
        mentions: JSON.stringify(mentions ?? []),
      };
    }),
    attachInput,
    attachShell,
    dismissMenus: (reason) => {
      const { slash, mention, emoji } = untracked(menus);
      if (untracked(hasPendingSkill)) {
        slash.dismiss(reason);
      }
      mention.close();
      emoji.dismiss(untracked(textarea).getTextarea());
      changed();
    },
    attachmentInputs,
    plusMenu,
    start: computed(() =>
      resolveStartControl({
        ...current(),
        canSubmit: current().canSubmit && !hasPendingSkill(),
      }),
    ),
    startPressed: (event) => {
      const { canSubmit, onBlockedSubmit } = live();
      if (event.button === 0 && (!canSubmit || untracked(hasPendingSkill))) {
        onBlockedSubmit?.();
      }
    },
    submit,
    inviteAccess: computed(() => {
      const { mentionDirectory, mentionMenuHost, visibleMessage } = frame();
      const mentions = mentionMenuHost.getMentions();
      if (
        !mentionDirectory?.inviteAccessAvailable ||
        !mentions.some((mention) => mention.access !== undefined)
      ) {
        return null;
      }
      return {
        text: visibleMessage,
        mentions,
        options: textarea().mentionMenu.selectedInviteOptions,
        change: (next) => {
          mentionMenuHost.commitDraft(visibleMessage, next);
          focusComposerInput(untracked(textarea).getTextarea(), { preventScroll: true });
        },
      };
    }),
    pet: computed(() => {
      const { context, draftOwnerKey, attachmentDraft } = current();
      const { composerLocked, menuVisible, visibleMessage } = frame();
      const sessions = context?.sessions.state.result?.sessions;
      const { attachments, reads } = attachmentDraft;
      const control = textarea();
      // The first reading of a theme may request it, which tells every subscriber at once.
      const branding = untracked(() => context?.theme.branding);
      return {
        seed: lobsterPetSeed(`${control.critterVisit}:${draftOwnerKey}`),
        mode: resolveLobsterPetMode(!context?.gateway.snapshot.offlineStable, sessions),
        runOutcome: resolveLobsterRunOutcome(sessions),
        visitsEnabled: context?.theme.settings.lobsterPetVisits !== false,
        residentEnabled: branding?.mascot !== "none",
        critters: branding?.critters,
        critterArtwork: branding?.artwork?.critters,
        soundsEnabled: context?.theme.settings.lobsterPetSounds === true,
        gatewayVersion:
          context?.config.current.serverVersion ??
          context?.gateway.snapshot.hello?.server?.version ??
          null,
        onVisitsDisabled: () => context?.theme.refresh(),
        floorEnabled:
          !composerLocked &&
          visibleMessage.length === 0 &&
          attachments.length === 0 &&
          reads.pendingReads === 0 &&
          !menuVisible &&
          !control.capabilityMenuOpen,
      };
    }),
  };
}
