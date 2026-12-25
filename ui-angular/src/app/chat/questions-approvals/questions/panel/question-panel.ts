import {
  afterRenderEffect,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import type { QuestionDraft } from "@ui/app/question-prompt.ts";
import {
  DESKTOP_PANEL_TOGGLE_EVENT,
  type DesktopPanelToggleDetail,
} from "@ui/components/panel-toggle-contract.ts";
import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  adjustTextareaHeight,
  disconnectTextareaOverflowObserver,
  handleTextareaOverflowInteraction,
  handleTextareaOverflowScroll,
  observeTextareaOverflow,
} from "@ui/pages/chat/components/chat-composer-dom.ts";
import {
  initializeQuestionDrafts,
  questionDraftValues,
  questionPreservesWhitespace,
} from "@ui/pages/chat/components/chat-question-answer-controls.ts";
import type {
  QuestionPanelProps,
  QuestionPanelQuestion,
} from "@ui/pages/chat/components/chat-question-types.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { handleQuestionKey } from "./question-keys";
import {
  resolveQuestionFreeText,
  resolveQuestionOptions,
  type QuestionFreeTextView,
  type QuestionOptionsView,
} from "./question-options";
import { createQuestionResource, type QuestionResource } from "./question-resource";
import { resolveQuestionStore, type QuestionStoreView } from "./question-store";

registerEnglishCatalog(registerChatQuestionPanelEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

const INTERACTIONS = [
  "beforeinput",
  "input",
  "compositionstart",
  "keydown",
  "blur",
  "wheel",
  "pointerdown",
] as const;

type TextareaEvent = Event & { currentTarget: HTMLTextAreaElement };

function isTextareaEvent(event: Event): event is TextareaEvent {
  return event.currentTarget instanceof HTMLTextAreaElement;
}

/** What the view renders. Each one is undefined while it is not on screen. */
export interface QuestionPanelElements {
  /** The group around an open question. It takes the focus and the keys. */
  readonly panel: Signal<HTMLElement | undefined>;
  /** The text of the question, or else the head of the panel. */
  readonly prompt: Signal<HTMLElement | undefined>;
  /** The button that opens a collapsed question. */
  readonly expand: Signal<HTMLElement | undefined>;
  /**
   * The field for an answer in own words. Leave its value alone: it is written from here, because
   * a secret must not reach a signal or a binding.
   */
  readonly answer: Signal<(HTMLElement & { value: string }) | undefined>;
  readonly hosts: Signal<HTMLElement | undefined>;
}

export interface QuestionPanelAction {
  readonly label: string;
  readonly disabled: boolean;
}

export interface QuestionPanelView {
  /** For `aria-label` of the group. */
  readonly title: string;
  /** The agent goes on without the answer, so the question itself is the heading. */
  readonly nonBlocking: boolean;
  /** Everything below belongs to an open question. */
  readonly collapsed:
    | {
        /** The title in bold. Undefined for a question that can wait. */
        readonly title: string | undefined;
        readonly text: string;
        readonly progress: string | undefined;
        readonly expandLabel: string;
      }
    | undefined;
  /** Goes through the questions of several requests. */
  readonly requests:
    { readonly position: string; readonly previous: string; readonly next: string } | undefined;
  /** "2/3" */
  readonly progress: string;
  readonly collapseLabel: string;
  /** The session that asks, when it is another one. */
  readonly source:
    | {
        readonly label: string;
        readonly sessionKey: string | undefined;
        readonly name: string;
        readonly href: string | undefined;
      }
    | undefined;
  /** Markdown. */
  readonly message: string | undefined;
  /** Markdown. Undefined when the message says the same. */
  readonly prompt: string | undefined;
  /** A step on the desktop of a computer. */
  readonly desktop: (QuestionPanelAction & { readonly hint: string }) | undefined;
  /** A step on another page. */
  readonly link:
    | {
        readonly label: string;
        readonly url: string;
        readonly target: string;
        readonly rel: string;
        readonly hint: string;
      }
    | undefined;
  readonly options: QuestionOptionsView | null;
  readonly store: QuestionStoreView | null;
  readonly freeText: QuestionFreeTextView | null;
  readonly disabled: boolean;
  readonly notice: string | undefined;
  readonly error: { readonly text: string; readonly dismissLabel: string | undefined } | undefined;
  readonly back: QuestionPanelAction | undefined;
  readonly skip: QuestionPanelAction | undefined;
  readonly advance: QuestionPanelAction;
}

export interface QuestionPanel {
  /** Null without a question. */
  readonly view: Signal<QuestionPanelView | null>;
  /** For `track`: another request gets other elements, so that nothing typed stays behind. */
  readonly requestKey: Signal<string | undefined>;
  readonly resource: QuestionResource;
  setCollapsed(collapsed: boolean): void;
  previousRequest(): void;
  nextRequest(): void;
  openSession(): void;
  openDesktop(): void;
  /** Takes or drops an option. The only answer of a question leads to the next one. */
  choose(value: string): void;
  /** For each input in the field of the answer. */
  setAnswer(value: string): void;
  setHosts(value: string): void;
  toggleSecret(): void;
  dismissError(): void;
  back(): void;
  skip(): Promise<void>;
  /** To the next question, or sends the answers after the last one. */
  advance(): Promise<void>;
  /** On the element `panel`. Its options carry `data-option-index`. */
  keydown(event: KeyboardEvent): void;
}

export interface QuestionPanelOptions {
  readonly props: Signal<QuestionPanelProps | null>;
  readonly elements: QuestionPanelElements;
  /** Loads what shows the view of a plugin. */
  readonly preparePreview?: () => Promise<unknown>;
  readonly context?: ApplicationContext;
}

/** One request on screen. Coming back to it later starts over, with the answers that it has. */
type Visit = {
  readonly index: WritableSignal<number>;
  /** Unless the owner of the panel decides it. */
  readonly collapsed: WritableSignal<boolean>;
  readonly pending: WritableSignal<"submit" | "skip" | null>;
  readonly autoFocus: boolean;
  touched: boolean;
};

/**
 * The panel above the composer that asks a question, one after the other. Create it in the
 * injection context of the view. Port of ui/src/pages/chat/components/chat-question-panel.tsx.
 */
export function createQuestionPanel(options: QuestionPanelOptions): QuestionPanel {
  const { props, elements } = options;
  const context = options.context ?? inject(APPLICATION_CONTEXT);
  const connection = subscribableSignal(
    () => context.gateway,
    (gateway) => gateway.snapshot,
  );
  const desktopAvailable = computed(() => {
    const snapshot = connection();
    return Boolean(snapshot && isDesktopPanelAvailable(snapshot));
  });

  const requestKey = computed(() => props()?.model.requestKey);
  const visit = computed((): Visit | null => {
    if (requestKey() === undefined) {
      return null;
    }
    const model = untracked(props)!.model;
    initializeQuestionDrafts(model.questions, model.drafts);
    return {
      index: signal(0),
      collapsed: signal(model.collapsed),
      pending: signal<"submit" | "skip" | null>(null),
      autoFocus: model.autoFocus !== false,
      touched: false,
    };
  });
  /** The drafts are changed in place. */
  const answered = signal(0);
  const state = computed(() => {
    const panel = props();
    const current = visit();
    const index = current?.index() ?? 0;
    const question = panel?.model.questions[index];
    if (!panel || !current || !question) {
      return null;
    }
    const { model } = panel;
    const pending = current.pending();
    return {
      panel,
      model,
      visit: current,
      question,
      index,
      pending,
      last: index === model.questions.length - 1,
      collapsed: panel.onCollapsedChange ? model.collapsed : current.collapsed(),
      disabled: pending !== null || model.disabled || (model.submitting ?? false),
    };
  });
  type State = NonNullable<ReturnType<typeof state>>;
  const live = () => untracked(state);

  const draftOf = ({ model, question }: Pick<State, "model" | "question">) =>
    model.drafts.get(question.questionId);
  const canSend = (model: State["model"], question: QuestionPanelQuestion) =>
    question.allowEmpty ||
    questionDraftValues(model.drafts.get(question.questionId), question).length > 0;
  const selection = computed((): ReadonlySet<string> => {
    answered();
    const current = state();
    return new Set((current && draftOf(current))?.selected);
  });
  const questionScope = computed(() => {
    const current = state();
    return current ? JSON.stringify([current.model.requestKey, current.question.questionId]) : "";
  });
  const revealed = linkedSignal({ source: questionScope, computation: () => false });

  // The question takes the focus when it opens and when another one follows.
  let focusedFor: { visit: Visit; collapsed: boolean; index: number } | undefined;
  let focusPanel = false;
  let focusExpand = false;
  let revealPrompt = false;
  afterRenderEffect(() => {
    const current = state();
    const panel = elements.panel();
    const expand = elements.expand();
    const prompt = elements.prompt();
    if (!current) {
      focusedFor = undefined;
      return;
    }
    const { visit: owner, collapsed, index } = current;
    const previous = focusedFor?.visit === owner ? focusedFor : undefined;
    if (!previous || previous.collapsed !== collapsed || previous.index !== index) {
      focusedFor = { visit: owner, collapsed, index };
      focusPanel = !collapsed && (previous !== undefined || owner.autoFocus);
    }
    if (focusPanel && panel?.isConnected) {
      focusPanel = false;
      focusProgrammatically(panel, { preventScroll: true });
    }
    if (focusExpand && collapsed && expand?.isConnected) {
      focusExpand = false;
      focusProgrammatically(expand, { preventScroll: true });
    }
    if (revealPrompt && panel && prompt?.isConnected) {
      revealPrompt = false;
      prompt.scrollIntoView({
        block:
          prompt.offsetHeight > Math.min(panel.clientHeight, window.innerHeight)
            ? "start"
            : "center",
        inline: "nearest",
        // Not in the types of TypeScript yet: scrolls the panel and nothing around it.
        ...{ container: "nearest" },
      });
    }
  });

  // The field follows the draft: after a reload, a chosen option, or the way back.
  effect((onCleanup) => {
    const field = elements.answer();
    if (!(field instanceof HTMLTextAreaElement)) {
      return;
    }
    const transcript = () => live()?.panel.getTranscriptElement?.() ?? null;
    observeTextareaOverflow(field, transcript);
    const on = (name: string, handler: (event: TextareaEvent) => void) =>
      listen(field, name, (event: Event) => {
        if (isTextareaEvent(event)) {
          handler(event);
        }
      });
    const stops = [
      ...INTERACTIONS.map((name) => on(name, handleTextareaOverflowInteraction)),
      on("scroll", handleTextareaOverflowScroll),
    ];
    onCleanup(() => {
      stops.forEach((stop) => stop());
      disconnectTextareaOverflowObserver(field);
    });
  });
  const transcriptSource = computed(() => props()?.getTranscriptElement);
  afterRenderEffect(() => {
    const field = elements.answer();
    const current = state();
    answered();
    transcriptSource();
    if (!field || !current) {
      return;
    }
    const text = draftOf(current)?.freeText ?? "";
    if (field.value !== text) {
      field.value = text;
    }
    if (field instanceof HTMLTextAreaElement) {
      adjustTextareaHeight(field);
    }
  });

  const setCollapsed = (collapsed: boolean) => {
    const current = live();
    if (!current) {
      return;
    }
    if (current.panel.onCollapsedChange) {
      current.panel.onCollapsedChange(collapsed);
    } else {
      current.visit.collapsed.set(collapsed);
      focusExpand = collapsed;
    }
  };
  const updateDraft = (current: State, draft: QuestionDraft) => {
    current.model.drafts.set(current.question.questionId, draft);
    answered.update((value) => value + 1);
    current.panel.onChange?.();
  };
  const move = (current: State, step: -1 | 1) => {
    revealPrompt = true;
    current.visit.touched = true;
    current.visit.index.set(current.index + step);
  };
  const choose = (value: string, stay = false) => {
    const current = live();
    if (!current || current.disabled) {
      return;
    }
    const { question } = current;
    current.visit.touched = true;
    const previous = draftOf(current);
    const selected = new Set(question.multiSelect ? previous?.selected : []);
    if (question.multiSelect && selected.has(value)) {
      selected.delete(value);
    } else {
      selected.add(value);
    }
    updateDraft(current, {
      selected,
      freeText: question.multiSelect ? (previous?.freeText ?? "") : "",
    });
    if (!stay && !question.multiSelect && !current.last) {
      move(current, 1);
    }
  };
  const resolve = async (kind: "submit" | "skip") => {
    const current = live();
    if (!current || current.disabled) {
      return;
    }
    const { panel, model } = current;
    const { onSubmit, onSkip } = panel;
    let run: () => void | Promise<void>;
    if (kind === "submit") {
      if (!onSubmit || !model.questions.every((question) => canSend(model, question))) {
        return;
      }
      const answers = Object.fromEntries(
        model.questions.map((question) => [
          question.questionId,
          questionDraftValues(model.drafts.get(question.questionId), question),
        ]),
      );
      run = () => onSubmit(answers);
    } else {
      if (!onSkip) {
        return;
      }
      run = () => onSkip();
    }
    const { pending } = current.visit;
    pending.set(kind);
    try {
      await run();
    } catch {
      // Whoever sent it shows the reason, through `model.error`.
    } finally {
      pending.set(null);
    }
  };
  const advance = async () => {
    const current = live();
    if (!current || current.disabled || !canSend(current.model, current.question)) {
      return;
    }
    if (current.last) {
      await resolve("submit");
    } else {
      move(current, 1);
    }
  };

  const optionsView = computed(() => {
    const current = state();
    return current && resolveQuestionOptions(current.question, selection());
  });
  const resource = createQuestionResource({
    context,
    preparePreview: options.preparePreview,
    request: computed(() => {
      const current = state();
      if (!current?.question.resource || current.collapsed) {
        return null;
      }
      const { model, question } = current;
      return {
        question,
        requestId: model.requestKey,
        sessionKey: model.sessionKey ?? "",
        agentId: model.agentId,
        selected: selection(),
        disabled: current.disabled,
        onSelection: (values) => {
          const latest = live();
          if (
            latest?.visit === current.visit &&
            latest.question.questionId === question.questionId
          ) {
            updateDraft(latest, { selected: new Set(values), freeText: "" });
          }
        },
      };
    }),
  });

  const view = computed((): QuestionPanelView | null => {
    const current = state();
    if (!current) {
      return null;
    }
    answered();
    const { panel, model, question, index, pending, disabled } = current;
    const nonBlocking = Boolean(model.nonBlocking);
    const progress = `${index + 1}/${model.questions.length}`;
    const freeText = draftOf(current)?.freeText ?? "";
    const skipping = pending === "skip";
    const desktop = desktopAvailable();
    const { requestPosition, collapsedLabel, requestedBySession } = model;
    return {
      title: model.title,
      nonBlocking,
      collapsed: current.collapsed
        ? {
            title: nonBlocking ? undefined : model.title,
            text: collapsedLabel ? `${collapsedLabel} · ${question.question}` : question.header,
            progress: collapsedLabel ? undefined : progress,
            expandLabel: t("chat.questions.expand"),
          }
        : undefined,
      requests: requestPosition && {
        position: `${requestPosition.current}/${requestPosition.total}`,
        previous: t("common.previous"),
        next: t("common.next"),
      },
      progress,
      collapseLabel: t("chat.questions.collapse"),
      source: requestedBySession
        ? {
            label: t("chat.questions.requestedBySession"),
            sessionKey: model.sessionKey,
            name: requestedBySession,
            href: model.requestedBySessionHref,
          }
        : undefined,
      message: model.message || undefined,
      prompt: nonBlocking || question.question !== model.message ? question.question : undefined,
      desktop: question.desktop && {
        label: t("chat.questions.openDesktop"),
        disabled: disabled || !desktop,
        hint: t(desktop ? "chat.questions.desktopStepHint" : "desktop.unavailable"),
      },
      link: question.url
        ? {
            label: t("chat.questions.openLink"),
            url: question.url,
            target: EXTERNAL_LINK_TARGET,
            rel: buildExternalLinkRel(),
            hint: t("chat.questions.externalStepHint"),
          }
        : undefined,
      options: optionsView(),
      store: resolveQuestionStore(question, model),
      freeText: resolveQuestionFreeText(question, {
        hasAnswer: Boolean(questionPreservesWhitespace(question) ? freeText : freeText.trim()),
        disabled,
        revealed: revealed(),
      }),
      disabled,
      notice: model.notice || undefined,
      error: model.error
        ? {
            text: t("chat.questions.submitFailed", { error: model.error }),
            dismissLabel: panel.onDismissError ? t("chat.actions.dismissError") : undefined,
          }
        : undefined,
      back: index > 0 ? { label: t("chat.questions.back"), disabled } : undefined,
      skip: panel.onSkip && {
        label: t(
          nonBlocking
            ? skipping
              ? "chat.asyncQuestions.dismissing"
              : "chat.asyncQuestions.dismiss"
            : skipping
              ? "chat.questions.skipping"
              : "chat.questions.skip",
        ),
        disabled,
      },
      advance: {
        label: t(
          pending === "submit" || model.submitting
            ? "chat.questions.submitting"
            : current.last
              ? "chat.questions.submit"
              : "chat.questions.next",
        ),
        disabled: disabled || !canSend(model, question) || !panel.onSubmit,
      },
    };
  });

  return {
    view,
    requestKey,
    resource,
    setCollapsed,
    previousRequest: () => live()?.panel.onPreviousRequest?.(),
    nextRequest: () => live()?.panel.onNextRequest?.(),
    openSession: () => live()?.panel.onOpenSession?.(),
    openDesktop() {
      const current = live();
      const source = current?.question.desktop?.source;
      if (!current || !source || current.disabled || !untracked(desktopAvailable)) {
        return;
      }
      const { model, panel } = current;
      const detail: DesktopPanelToggleDetail = {
        open: true,
        requestId: model.requestKey,
        sessionKey: model.sessionKey,
        environmentId:
          source.kind === "host"
            ? "gateway"
            : source.kind === "node"
              ? `node:${source.nodeId}`
              : source.environmentId,
      };
      window.dispatchEvent(new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, { detail }));
      // The desktop belongs to the session that asked. The event waits until that one is open.
      if (model.requestedBySession) {
        panel.onOpenSession?.();
      }
    },
    choose: (value) => choose(value),
    setAnswer(value) {
      const current = live();
      if (!current || current.disabled) {
        return;
      }
      const { question } = current;
      current.visit.touched = true;
      const typed = questionPreservesWhitespace(question) ? value : value.trim();
      updateDraft(current, {
        selected:
          !question.multiSelect && typed ? new Set() : (draftOf(current)?.selected ?? new Set()),
        freeText: value,
      });
    },
    setHosts: (value) => live()?.panel.onSecretStoreAllowedHostsChange?.(value),
    toggleSecret: () => revealed.update((shown) => !shown),
    dismissError: () => live()?.panel.onDismissError?.(),
    back() {
      const current = live();
      if (current && !current.disabled && current.index > 0) {
        move(current, -1);
      }
    },
    skip: () => resolve("skip"),
    advance,
    keydown(event) {
      const current = live();
      if (!current || current.disabled || current.collapsed) {
        return;
      }
      const shown = untracked(optionsView);
      handleQuestionKey(event, current.question, {
        values: shown?.rows.map(({ value }) => value) ?? [],
        role: shown?.optionRole,
        answered: canSend(current.model, current.question),
        touched: current.visit.touched,
        advance: () => void advance(),
        choose,
        focusAnswer: () =>
          [untracked(elements.hosts), untracked(elements.answer)]
            .find((element) => element?.isConnected)
            ?.focus(),
      });
    },
  };
}
