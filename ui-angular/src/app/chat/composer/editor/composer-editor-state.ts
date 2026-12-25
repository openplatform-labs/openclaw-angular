import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatGoalsEnglish } from "@ui/i18n/locales/en-chat-goals.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { readComposerEditor } from "@ui/lib/composer-input.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readComposerRunProgress } from "@ui/pages/chat/chat-run-working.ts";
import type { ComposerEditorOptions } from "./composer-editor-options";
import { createComposerKeys, type ComposerKeys } from "./composer-keydown";
import type { ComposerMenus, ComposerProposal } from "./composer-menus";
import { createComposerPrediction, type ComposerPrediction } from "./composer-prediction";
import { createComposerSubmit, type ComposerSubmit } from "./composer-submit";
import {
  createComposerTextInput,
  type ComposerTextInput,
  type TextRange,
} from "./composer-text-input";
import { slashArgumentHint } from "./slash-arguments";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatGoalsEnglish);

/**
 * What the composer has on top of `ChatComposerState`: the keys, sending, the menus and the
 * prediction. The editor view, the menus and the composer frame share one of these.
 */
export interface ComposerEditor {
  readonly options: ComposerEditorOptions;
  readonly text: ComposerTextInput;
  readonly submit: ComposerSubmit;
  readonly keys: ComposerKeys;
  readonly prediction: ComposerPrediction;

  readonly canCompose: Signal<boolean>;
  /** A dictation or a goal that is being saved holds the text. */
  readonly locked: Signal<boolean>;
  readonly placeholder: Signal<string>;
  /** The text of the command that the placeholder continues, or empty. */
  readonly placeholderPrefix: Signal<string>;
  readonly mentionsUnsupported: Signal<boolean>;
  /** Why the people in the draft keep it from being sent. */
  readonly mentionError: Signal<string | null>;

  readonly menus: Signal<ComposerMenus | null>;
  registerMenus(menus: ComposerMenus): () => void;
  readonly proposal: Signal<ComposerProposal | null>;
  registerProposal(proposal: ComposerProposal): () => void;
  /** The scrolling context above the text, such as attachments. The text leaves room for it. */
  readonly contextElement: Signal<HTMLElement | null>;
  registerContextElement(element: HTMLElement): () => void;

  /** For a menu that wrote its choice into the textarea: saves it and reports the typing. */
  commitMenuDraft(next: string, mentions?: readonly HumanMention[]): void;
  /** Types `text` in place of a range of the draft. False when the text cannot be edited now. */
  replaceText(range: TextRange, text: string): boolean;
  /** The range is a chip: a person, a skill or a link to a session. */
  isToken(range: TextRange): boolean;
  acceptPrediction(): boolean;
  /** Once true for the textarea that replaces one with focus, after the conversation changed. */
  takeFocus(): boolean;
}

function registry<T extends object>() {
  const current = signal<T | null>(null);
  return {
    current: current.asReadonly(),
    register(next: T): () => void {
      current.set(next);
      return () => current.update((value) => (value === next ? null : value));
    },
  };
}

/** Create it in the injection context of the pane, with the lifetime of its composer state. */
export function createComposerEditor(options: ComposerEditorOptions): ComposerEditor {
  const { props, composer, goal, dictation } = options;
  const { element } = composer;
  const document = inject(DOCUMENT);
  const menus = registry<ComposerMenus>();
  const proposal = registry<ComposerProposal>();
  const context = registry<HTMLElement>();
  const visible = signal(document.visibilityState !== "hidden");
  inject(DestroyRef).onDestroy(
    listen(document, "visibilitychange", () => visible.set(document.visibilityState !== "hidden")),
  );

  const canCompose = computed(() => props().canCompose ?? props().canSend);
  const mentionsUnsupported = computed(
    () => props().mentionsUnsupported === true || goal.mode() !== null,
  );
  const prediction = createComposerPrediction(() => {
    const current = props();
    const { composerPredictions: predictions, gatewayClient: client } = current;
    if (!predictions || !client) {
      return null;
    }
    const { runWorking } = readComposerRunProgress(current);
    return {
      gateway: predictions.gateway,
      client,
      sessionKey: current.sessionKey,
      sessionId: current.currentSessionId ?? null,
      enabled: predictions.enabled,
      eligible:
        predictions.active &&
        current.connected &&
        current.canSend &&
        !current.submitDisabledReason &&
        !current.suggestionComposer &&
        !current.realtimeTalkActive &&
        !element.composing() &&
        !dictation?.snapshot().active &&
        !goal.mode() &&
        !composer.replyTarget() &&
        !composer.draft() &&
        !element.value &&
        composer.attachments().length === 0 &&
        composer.pendingAttachmentReads() === 0 &&
        visible(),
      idle: !runWorking && !current.sending && current.queue.length === 0,
    };
  });

  const text: ComposerTextInput = createComposerTextInput({
    editor: options,
    menus: menus.current,
    proposal: proposal.current,
    prediction,
    submit: () => submit,
  });
  const submit: ComposerSubmit = createComposerSubmit({
    editor: options,
    menus: menus.current,
    proposal: proposal.current,
    mentionsUnsupported,
    commit: (value) => text.commit(value),
  });

  const acceptPrediction = () =>
    untracked(() => {
      const { textarea } = element;
      if (!textarea || textarea.value || element.composing() || !canCompose()) {
        return false;
      }
      const taken = prediction.take();
      return taken !== null && text.replace(textarea, { start: 0, end: 0, text: taken });
    });
  const keys = createComposerKeys({
    editor: options,
    menus: menus.current,
    proposal: proposal.current,
    prediction,
    submit,
    acceptPrediction,
  });

  // Before the view renders: the old textarea is gone afterwards, and its focus with it.
  let focusNext = false;
  effect(() => {
    options.scopeKey();
    untracked(() => {
      focusNext ||= element.hasFocus;
      text.reset();
    });
  });

  const argumentHint = computed(() =>
    goal.mode() ? undefined : slashArgumentHint(text.shown(), props()),
  );
  return {
    options,
    text,
    submit,
    keys: {
      handle: (event) => untracked(() => keys.handle(event)),
      stopFromEscape: () => untracked(() => keys.stopFromEscape()),
      ownsEscape: () => untracked(() => keys.ownsEscape()),
    },
    prediction,

    canCompose,
    locked: computed(() => dictation?.snapshot().locksComposer === true || goal.submitting()),
    placeholder: computed(() =>
      goal.mode()
        ? t("chat.goals.objectivePlaceholder")
        : (argumentHint() ??
          t("chat.composer.placeholder", { name: props().assistantName || "agent" })),
    ),
    placeholderPrefix: computed(() => (argumentHint() ? text.shown() : "")),
    mentionsUnsupported,
    mentionError: computed(() =>
      composer.mentions().length > 0 &&
      (mentionsUnsupported() || composer.draft().trimStart().startsWith("/"))
        ? t("chat.mentions.unsupported")
        : null,
    ),

    menus: menus.current,
    registerMenus: menus.register,
    proposal: proposal.current,
    registerProposal: proposal.register,
    contextElement: context.current,
    registerContextElement: context.register,

    commitMenuDraft: (next, mentions) =>
      untracked(() => {
        text.commit(next, mentions);
        // The menus set the caret in a microtask, before the next render. The editor of the chips
        // must not see the new people with the old text then.
        element.write(composer.draft());
        props().onTypingChange?.(Boolean(next.trim()), next);
      }),
    replaceText: (range, value) =>
      untracked(() => {
        const { textarea } = element;
        return textarea !== null && text.replace(textarea, { ...range, text: value });
      }),
    isToken({ start, end }) {
      const { textarea } = element;
      return (textarea && readComposerEditor(textarea)?.isAtomicRange(start, end)) ?? false;
    },
    acceptPrediction,
    takeFocus() {
      const taken = focusNext;
      focusNext = false;
      return taken;
    },
  };
}
