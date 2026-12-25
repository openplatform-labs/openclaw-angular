import { afterRenderEffect, computed, linkedSignal, untracked, type Signal } from "@angular/core";
import { pathForSession } from "@ui/app-session-path-builder.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { SessionLinkTarget } from "@ui/components/markdown-session-links.ts";
import {
  createAsyncQuestionPanelProps,
  createAsyncQuestionPresentation,
  subscribeAsyncQuestionState,
} from "@ui/pages/chat/components/chat-async-question.ts";
import type { AsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.types.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type {
  QuestionPanelOptions,
  QuestionPanelProps,
} from "@ui/pages/chat/components/chat-question-types.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { ownerSignal, parkedSignal } from "../../../core/adapters/owner-signal";
import type { ComposerElement } from "../../../pages/chat/composer-state";
import { layerProps } from "../../transcript/view/layer-props";
import { presentationSignal } from "../../transcript/view/presentation-signal";
import { gatewayQuestionPanel } from "./panel/gateway-question";

type AsyncQuestionProps = Parameters<typeof createAsyncQuestionPresentation>[1];

/** What the questions read of the view model of a pane. `PaneChatProps` has all of it. */
export type ComposerQuestionsProps = Omit<AsyncQuestionProps, "onReopen"> &
  Pick<
    ChatComposerProps,
    | "paneId"
    | "currentAgentId"
    | "disabledBanner"
    | "gatewayQuestionPrompts"
    | "gatewayQuestionSources"
    | "getTranscriptElement"
    | "onGatewayQuestionChange"
    | "onGatewayQuestionSubmit"
    | "onGatewayQuestionSkip"
  > & {
    readonly getQueue?: () => AsyncQuestionProps["queue"];
    readonly transcriptVisible?: PresentationValue;
    readonly basePath?: string;
    readonly onOpenSessionLink?: (target: SessionLinkTarget) => void;
  };

export interface ComposerQuestionsOptions {
  /** Null while the pane shows no conversation. */
  readonly props: Signal<ComposerQuestionsProps | null>;
  /** The composer that the questions stand above. `ChatComposerState` has both. */
  readonly composer: { readonly draft: Signal<string>; readonly element: ComposerElement };
}

export interface ComposerQuestions {
  /** For the summaries in the conversation, and `asyncQuestions` of `createChatView`. */
  readonly presentation: Signal<AsyncQuestionPresentation | null>;
  /** For `createQuestionPanel`. Null without an open question. */
  readonly panel: Signal<QuestionPanelProps | null>;
  /** A question of the gateway is open, so the progress beside the composer makes room. */
  readonly expanded: Signal<boolean>;
}

type Request = {
  readonly key: string;
  /** Undefined for a question of the gateway, which holds up a run. */
  readonly optional: string | undefined;
  readonly restoreComposer: boolean;
  readonly panel: (options: QuestionPanelOptions) => QuestionPanelProps;
};

type Source = {
  readonly requests: readonly Request[];
  readonly gatewayIds: readonly string[];
  readonly optionalIds: readonly string[];
  /** The user is writing, so a question that can wait stays small. */
  readonly editing: boolean;
};

type Disclosure = {
  readonly active: string | null;
  readonly gatewayIds: readonly string[];
  /** Optional questions that were on screen. They keep the size that the user gave them. */
  readonly seen: readonly string[];
  readonly collapsed: boolean;
};

const CLOSED: Disclosure = { active: null, gatewayIds: [], seen: [], collapsed: false };
const NOTHING: Source = { requests: [], gatewayIds: [], optionalIds: [], editing: false };

function markSeen(state: Disclosure, request: Request | undefined): Disclosure {
  return request?.optional && !state.seen.includes(request.optional)
    ? { ...state, seen: [...state.seen, request.optional] }
    : state;
}

/** Which question is open after the questions changed. */
function nextDisclosure(source: Source, previous: Disclosure): Disclosure {
  const { requests, gatewayIds, optionalIds, editing } = source;
  let state: Disclosure = {
    ...previous,
    gatewayIds,
    seen: optionalIds.filter((id) => previous.seen.includes(id)),
  };
  const arrived = gatewayIds.find((id) => !previous.gatewayIds.includes(id));
  if (arrived && !gatewayIds.some((id) => state.active === `gateway:${id}`)) {
    state = { ...state, active: `gateway:${arrived}`, collapsed: false };
  }
  let request = requests.find(({ key }) => key === state.active);
  if (!request) {
    request = requests[0];
    state = { ...state, active: request?.key ?? null };
    if (request && !request.optional) {
      state = { ...state, collapsed: false };
    } else if (request?.optional && !state.seen.includes(request.optional)) {
      state = { ...state, collapsed: editing };
    }
  }
  return markSeen(state, request);
}

/**
 * The questions that wait for an answer: those of the gateway, and those that an agent asked while
 * it went on working. One of them stands above the composer. Create it once per pane, in an
 * injection context.
 *
 * Port of ui/src/pages/chat/components/chat-composer-questions.ts and chat-composer-question.tsx.
 */
export function createComposerQuestions(options: ComposerQuestionsOptions): ComposerQuestions {
  const { props, composer } = options;
  const { element } = composer;
  /** The open question took the focus of the composer. */
  let heldFocus = false;
  let restoreFocus = false;

  const transcript = computed(() => {
    const paneId = props()?.paneId;
    return paneId === undefined ? null : getTranscriptState(paneId);
  });
  const visible = presentationSignal(() => props()?.transcriptVisible ?? true);
  const revision = parkedSignal(
    ownerSignal(transcript, {
      read: (owner) => owner?.asyncQuestionRevision,
      subscribe: (owner, notify) =>
        owner ? subscribeAsyncQuestionState(owner, notify) : undefined,
    }),
    visible,
  );

  const presentation = computed((): AsyncQuestionPresentation | null => {
    revision();
    const chat = props();
    const state = transcript();
    if (!chat || !state) {
      return null;
    }
    const queue = chat.getQueue?.() ?? chat.queue;
    const { messages } = chat;
    // It loads and saves the drafts, which must not become a dependency.
    return untracked(() =>
      createAsyncQuestionPresentation(
        state,
        layerProps(chat, {
          messages,
          queue,
          onReopen: (itemId: string, scope: string) => {
            restoreFocus ||= heldFocus;
            heldFocus = false;
            select(JSON.stringify([scope, itemId]));
          },
        }),
      ),
    );
  });

  const source = computed((): Source => {
    const chat = props();
    const questions = presentation();
    if (!chat || !questions) {
      return NOTHING;
    }
    const prompts =
      chat.gatewayQuestionPrompts?.filter((prompt) => prompt.status === "pending") ?? [];
    const optionalId = (itemId: string) =>
      JSON.stringify([chat.sessionKey, chat.currentAgentId, itemId]);
    const gatewayRequests = prompts.map((prompt): Request => {
      const { sessionKey } = prompt;
      const agentId = prompt.agentId ?? chat.currentAgentId;
      const requestedBySession = chat.gatewayQuestionSources?.get(prompt.id);
      return {
        key: `gateway:${prompt.id}`,
        optional: undefined,
        restoreComposer: requestedBySession === undefined,
        panel: (panelOptions) =>
          gatewayQuestionPanel(prompt, {
            ...panelOptions,
            requestedBySession,
            requestedBySessionHref:
              requestedBySession !== undefined && sessionKey
                ? (pathForSession("chat", agentId, sessionKey, chat.basePath, { exactKey: true }) ??
                  undefined)
                : undefined,
            onOpenSession:
              sessionKey && chat.onOpenSessionLink
                ? () => chat.onOpenSessionLink?.({ sessionKey, agentId })
                : undefined,
            onChange: chat.onGatewayQuestionChange,
            onSubmit: chat.onGatewayQuestionSubmit
              ? (answers) => chat.onGatewayQuestionSubmit?.(prompt.id, answers)
              : undefined,
            onSkip: chat.onGatewayQuestionSkip
              ? () => chat.onGatewayQuestionSkip?.(prompt.id)
              : undefined,
          }),
      };
    });
    const optionalRequests = questions.submit
      ? questions.pending.map((question): Request => ({
          key: JSON.stringify([questions.scope, question.itemId]),
          optional: optionalId(question.itemId),
          restoreComposer: false,
          panel: (panelOptions) => createAsyncQuestionPanelProps(question, questions, panelOptions),
        }))
      : [];
    return {
      requests:
        chat.disabledBanner?.kind === "composer-replacement"
          ? []
          : [...gatewayRequests, ...optionalRequests],
      gatewayIds: prompts.map((prompt) => prompt.id),
      optionalIds: questions.pending.map((question) => optionalId(question.itemId)),
      editing: Boolean(untracked(composer.draft).trim()) || element.hasFocus,
    };
  });

  const disclosure = linkedSignal<Source, Disclosure>({
    source,
    computation: (current, previous) => nextDisclosure(current, previous?.value ?? CLOSED),
  });
  function select(key: string) {
    const request = untracked(source).requests.find((item) => item.key === key);
    disclosure.update((state) => markSeen({ ...state, active: key, collapsed: false }, request));
  }

  const active = computed(() => {
    const { requests } = source();
    const index = Math.max(
      0,
      requests.findIndex(({ key }) => key === disclosure().active),
    );
    const request = requests[index];
    return request && { index, request };
  });

  // The composer gets back the focus that a question took, once it can have it.
  afterRenderEffect(() => {
    const holds = active()?.request.restoreComposer === true && !disclosure().collapsed;
    const textarea = element.current();
    restoreFocus ||= !holds && heldFocus;
    heldFocus = holds;
    if (!holds && restoreFocus && textarea?.isConnected) {
      restoreFocus = false;
      untracked(() => element.focus());
    }
  });

  return {
    presentation,
    panel: computed(() => {
      const current = active();
      if (!current) {
        return null;
      }
      const { requests } = source();
      const { index, request } = current;
      const open = (next: number) => {
        const target = requests[(next + requests.length) % requests.length];
        if (target) {
          select(target.key);
        }
      };
      return {
        ...request.panel({
          collapsed: disclosure().collapsed,
          onCollapsedChange: (collapsed) => {
            restoreFocus = collapsed && (request.restoreComposer || request.optional !== undefined);
            disclosure.update((state) => ({ ...state, collapsed }));
          },
          requestPosition:
            requests.length > 1 ? { current: index + 1, total: requests.length } : undefined,
          onPreviousRequest: () => open(index - 1),
          onNextRequest: () => open(index + 1),
        }),
        getTranscriptElement: props()?.getTranscriptElement,
      };
    }),
    expanded: computed(() => active()?.request.restoreComposer === true && !disclosure().collapsed),
  };
}
