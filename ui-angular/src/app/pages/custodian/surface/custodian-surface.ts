import { afterRenderEffect, computed, effect, untracked } from "@angular/core";
import { SYSTEM_AGENT_ID } from "@openclaw-src/system-agent/agent-id.js";
import type { WizardStep } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { custodianAlertStore } from "@ui/pages/custodian/custodian-alert-store.ts";
import {
  custodianSessionStore,
  type CustodianSessionStore,
} from "@ui/pages/custodian/custodian-session-store.ts";
import {
  createPluginHelpRequest,
  currentPluginHelpReference,
  pluginHelpFocusRequest,
} from "@ui/pages/custodian/plugin-help.ts";
import { sessionVariant } from "@ui/pages/custodian/session-lifecycle.ts";
import type { CustodianMessage } from "@ui/pages/custodian/transcript.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { createCustodianActions, type CustodianActions } from "./custodian-actions";
import { custodianMessageGroup, isOperationApproval } from "./custodian-transcript";

// The sign-in keeps the text of its outcome, so the texts have to be there before it ends.
registerEnglishCatalog(registerModelSetupEnglish);

/** What the logic asks of the rendered view. Targets that are not on screen are ignored. */
export type CustodianSurfaceView = {
  focusComposer(this: void, options?: FocusOptions): void;
  /** Scrolls the last transcript row into view with block "nearest". */
  revealLatest(this: void): void;
};

export type CustodianSurfaceOptions = {
  context: ApplicationContext;
  /** Defaults to the conversation that all surfaces share. */
  store?: () => CustodianSessionStore;
  /** The actions of an enclosing page, so that both show the same running command. */
  actions?: () => CustodianActions | undefined;
  onboarding: () => boolean;
  newAgentIntent: () => boolean;
  view: CustodianSurfaceView;
};

export type CustodianQuestionCard = {
  header: string;
  question: string;
  options: { value: string; label: string; description?: string; recommended?: boolean }[];
  disabled: boolean;
  select(this: void, label: string): void;
  skip(this: void): void;
};

export type CustodianWizardCard = {
  step: WizardStep;
  /** Accessible name of the section. */
  label: string;
  title: string | null;
  value: unknown;
  busy: boolean;
  inputId: string;
  sensitiveRevealed: boolean;
  change(this: void, value: unknown): void;
  answer(this: void, value: unknown): void;
  toggleSensitiveVisibility(this: void): void;
  /** Null when the gateway cannot cancel a step. Disabled while `busy`. */
  cancel: ((this: void) => void) | null;
};

export type CustodianTranscriptEntry = {
  id: number;
  group: MessageGroup | null;
  /** Follows this row when older sessions end here. */
  earlierDivider: { kind: "divider"; key: string; label: string; timestamp: number } | null;
  question: CustodianQuestionCard | null;
  wizard: CustodianWizardCard | null;
};

export type CustodianComposer = {
  /** A secret needs a password field without autocomplete; its draft is kept apart. */
  sensitive: boolean;
  value: string;
  /** Also the accessible name of the field. */
  placeholder: string;
  disabled: boolean;
  sendDisabled: boolean;
};

const PLUGIN_STARTERS = [
  ["custodian.pluginStarterPurpose", "custodian.pluginPromptPurpose"],
  ["custodian.pluginStarterTools", "custodian.pluginPromptTools"],
  ["custodian.pluginStarterSetup", "custodian.pluginPromptSetup"],
] as const;

/**
 * The conversation with the custodian, for its page and its panel. Create it in the injection
 * context of the component that shows it: the session connects with the first change detection.
 */
export function createCustodianSurface(options: CustodianSurfaceOptions) {
  const { context, view } = options;
  const getStore = options.store ?? (() => custodianSessionStore);
  const presentation = createCustodianActions(getStore);
  const actions = computed(() => options.actions?.() ?? presentation.actions);
  const store = ownerSignal(getStore, {
    read: (source) => source,
    subscribe: (source, notify) => source.subscribe(notify),
  });
  const alertStore = ownerSignal(() => custodianAlertStore, {
    read: (source) => source,
    subscribe: (source, notify) => source.subscribe(notify),
  });

  effect((onCleanup) => {
    const source = getStore();
    const variant = sessionVariant(options.onboarding(), options.newAgentIntent());
    untracked(() => source.connect(context, variant));
    onCleanup(presentation.retire);
  });
  effect(() => {
    const source = store();
    const alerts = alertStore();
    untracked(() => {
      if (source.canSend && !source.sensitive && !source.hasUnresolvedQuestion()) {
        alerts.askIfReady(
          (question, admission, display) => void source.send(question, display, false, admission),
        );
      }
    });
  });

  // The store also publishes when the selected plugin changes.
  const plugin = computed(() => {
    store();
    return currentPluginHelpReference(context);
  });
  const sending = computed(() => actions().session.sending() || store().sending);
  const activeWizardMessage = computed(() => {
    const { wizardInputPending, messages } = store();
    return wizardInputPending ? messages.findLast((message) => message.step !== null) : undefined;
  });
  const pluginWelcome = computed(() => {
    const source = store();
    return Boolean(
      plugin() &&
      source.activeVariant === "caretaker" &&
      !source.sensitive &&
      !source.hasUnresolvedQuestion(),
    );
  });

  function questionCard(message: CustodianMessage): CustodianQuestionCard | null {
    const { question } = message;
    if (!question) {
      return null;
    }
    const source = store();
    const key = `${message.id}:${question.id}`;
    const dismissed = source.dismissedQuestions.has(key);
    if (dismissed && !isOperationApproval(message)) {
      return null;
    }
    const { session } = actions();
    return {
      header: question.header,
      question: question.question,
      options: question.options.map(({ label, description, recommended }) => ({
        value: label,
        label,
        description,
        recommended,
      })),
      disabled:
        session.sending() || !source.canSend || dismissed || source.answeredQuestions.has(key),
      select: (label) => session.answerQuestion(message, label),
      skip() {
        if (question.skipAction !== "exit") {
          view.focusComposer({ preventScroll: true });
        }
        session.dismissQuestion(message);
      },
    };
  }

  function wizardCard(message: CustodianMessage): CustodianWizardCard | null {
    const { step } = message;
    if (!step || message !== activeWizardMessage()) {
      return null;
    }
    const source = store();
    const { session } = actions();
    return {
      step,
      label: formatUiExternalText(step.title ?? step.message, "Setup"),
      title: step.title ? formatUiExternalText(step.title) : null,
      value: source.wizardValue,
      busy: session.sending() || !source.canSend,
      inputId: `custodian-wizard-input-${message.id}`,
      sensitiveRevealed: source.wizardSecretVisible,
      change: (value) => source.setWizardValue(value),
      answer: (value) => session.answerWizardStep(message, value),
      toggleSensitiveVisibility: () => source.toggleWizardSecretVisibility(),
      cancel: source.wizardCancelAvailable ? () => session.cancelWizardStep(message) : null,
    };
  }

  // A focus request can wait for the field: another prompt may hide it.
  const focusRequest = computed(() => {
    const source = store();
    return !source.sensitive && !source.wizardInputPending && source.chatAvailable
      ? pluginHelpFocusRequest(context)
      : 0;
  });
  let lastFocusRequest = 0;
  afterRenderEffect(() => {
    const request = focusRequest();
    if (request > 0 && request !== lastFocusRequest) {
      lastFocusRequest = request;
      untracked(() => view.focusComposer());
    }
  });
  const latestMessageId = computed(() => store().messages.at(-1)?.id ?? null);
  let revealed = false;
  afterRenderEffect((onCleanup) => {
    if (latestMessageId() === null && !revealed) {
      return;
    }
    revealed = true;
    const frame = requestAnimationFrame(() => view.revealLatest());
    onCleanup(() => cancelAnimationFrame(frame));
  });

  const send = () => untracked(actions).session.send();

  return {
    store,
    actions,
    /** Without a usable model there is no conversation, only its setup. */
    mode: computed<"setup" | "conversation">(() =>
      store().setupRequired || store().autoSetup.blocksGreeting ? "setup" : "conversation",
    ),
    /** In "setup": explain that a model is missing. The setup card can take its place. */
    modelRequired: computed(() => {
      const { autoSetup } = store();
      return !autoSetup.blocksGreeting || autoSetup.dismissed;
    }),
    openModelSetup: () => void untracked(store).exitSetup("model-setup"),

    alert: computed(() => {
      // Its owner can lose access without telling the alert store.
      store();
      return alertStore().alert;
    }),
    dismissAlert: () => custodianAlertStore.dismiss(),
    eventNudge: computed(() => {
      const source = store();
      const nudge = options.onboarding() || source.eventNudgePending ? null : source.eventNudge;
      return (
        nudge && {
          nudge,
          disabled: !source.canSend || source.sensitive || source.hasUnresolvedQuestion(),
          send: actions().session.sendEventNudge,
          dismiss: () => source.dismissEventNudge(),
        }
      );
    }),
    pluginIntro: computed(() => {
      const reference = plugin();
      if (!reference || !pluginWelcome() || store().hasRealUserTurn()) {
        return null;
      }
      const name = reference.name;
      return {
        title: t("custodian.pluginIntroTitle", { plugin: name }),
        starters: PLUGIN_STARTERS.map(([label, prompt]) => ({
          label: t(label),
          ask() {
            const current = currentPluginHelpReference(context);
            if (current) {
              const question = t(prompt, { plugin: current.name });
              void createPluginHelpRequest(context, current)({ question });
            }
          },
        })),
      };
    }),

    entries: computed<CustodianTranscriptEntry[]>(() => {
      const { messages, earlierBoundaryAfterId } = store();
      return messages
        .filter((message) => !pluginWelcome() || !message.optionalWelcome)
        .map((message) => ({
          id: message.id,
          group: custodianMessageGroup(message),
          earlierDivider:
            message.id === earlierBoundaryAfterId
              ? {
                  kind: "divider",
                  key: "custodian-earlier",
                  label: t("custodian.earlier"),
                  timestamp: message.at,
                }
              : null,
          question: questionCard(message),
          wizard: wizardCard(message),
        }));
    }),
    /** Options of the shared message view for `group`. */
    groupOptions: computed(() => ({
      showReasoning: false,
      showToolCalls: false,
      assistantName: t("custodian.title"),
      agentId: SYSTEM_AGENT_ID,
    })),
    thinking: computed(() => store().sending),
    /** The last turn has an unknown outcome until the connection is back. */
    reconnecting: computed(() => {
      const source = store();
      return source.abandonedTurnOutcomeUnknown && !source.chatAvailable && !source.error;
    }),
    /** Failure or staleness of the saved transcript, which is repeated automatically. */
    transcriptStatus: computed(() => store().transcript.status),
    /** `startup` replaces the empty transcript instead of following its rows. */
    error: computed(() => {
      const source = store();
      return source.error
        ? {
            message: source.error,
            startup: source.messages.length === 0 && !sending(),
            retry:
              source.activeClient && source.chatAvailable && source.canRetry()
                ? actions().session.retry
                : null,
          }
        : null;
    }),

    /** Null while a wizard step has its own field. */
    composer: computed<CustodianComposer | null>(() => {
      if (activeWizardMessage()) {
        return null;
      }
      const source = store();
      const { sensitive, input, canSend } = source;
      const reference = plugin();
      return {
        sensitive,
        value: input,
        placeholder: sensitive
          ? t("custodian.sensitivePlaceholder")
          : reference
            ? t("custodian.pluginPlaceholder", { plugin: reference.name })
            : t("custodian.placeholder"),
        disabled: sensitive ? sending() || !canSend : !source.chatAvailable,
        sendDisabled: sending() || !input.trim() || !canSend,
      };
    }),
    setInput: (value: string) => untracked(store).setInput(value),
    send,
    /**
     * Enter sends, Shift+Enter breaks the line, and Enter that ends a composition does neither.
     * The view also passes compositionend to recordCompositionEnd, and keyup and blur to
     * clearCompositionEnd, both from ui/src/lib/ime.ts.
     */
    keydown(event: KeyboardEvent): void {
      if (event.key !== "Enter" || event.shiftKey || isComposingKeyboardEvent(event)) {
        return;
      }
      event.preventDefault();
      send();
    },
  };
}

export type CustodianConversation = ReturnType<typeof createCustodianSurface>;
