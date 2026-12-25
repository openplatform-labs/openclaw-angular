import { computed, DestroyRef, inject, type Signal } from "@angular/core";
import { getActiveConsumer } from "@angular/core/primitives/signals";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { storeSignal } from "../../../core/state/store-signal";

type RunPresentation = ReturnType<typeof chatRunPresentation<ChatPageHost>>;

/** Transcript, tool, approval and status fields of the run a pane shows. */
export type ChatRunSnapshot = Readonly<RunPresentation["values"]>;
export type ChatToolMessage = Readonly<Record<string, unknown>>;

/**
 * Three granularities, as in ui/src: streamed text changes only `stream` (and `run`), progress of
 * one tool changes only that tool message (and `run`), and everything else changes `nonText`.
 */
export type ChatRunView = {
  /** Changes with every publication, including each streamed frame. Prefer the narrower signals. */
  readonly run: Signal<ChatRunSnapshot>;
  /**
   * Unchanged while text streams or a tool reports progress. Its `chatStream` and
   * `chatToolMessages` can therefore be behind; read them from `stream` and `toolMessage`.
   */
  readonly nonText: Signal<ChatRunSnapshot>;
  /** Text of the reply being written, or null when no reply is streaming. */
  readonly stream: Signal<string | null>;
  /** One tool call. Subscribes until `destroyRef`, or the calling context, is destroyed. */
  toolMessage(
    runId: string,
    toolCallId: string,
    destroyRef?: DestroyRef,
  ): Signal<ChatToolMessage | undefined>;
};

/** Needs an injection context. */
export function createChatRunView(host: ChatPageHost): ChatRunView {
  const presentation = chatRunPresentation(host);
  const snapshot = (subscribe: RunPresentation["subscribe"]) => {
    let revision = 0;
    const published = storeSignal({ subscribe }, () => ++revision);
    return computed((): ChatRunSnapshot => {
      published();
      return { ...presentation.values };
    });
  };
  return {
    run: snapshot(presentation.subscribe),
    nonText: snapshot(presentation.subscribeNonText),
    stream: storeSignal(presentation, () => presentation.values.chatStream ?? null, {
      equal: Object.is,
    }),
    toolMessage: (runId, toolCallId, destroyRef) =>
      storeSignal(
        { subscribe: (notify) => presentation.subscribeToolMessage(runId, toolCallId, notify) },
        () => presentation.readToolMessage(runId, toolCallId),
        { destroyRef: destroyRef ?? inject(DestroyRef) },
      ),
  };
}

/**
 * Lets signals and templates track run fields read from the pane state itself, such as
 * `host.chatRunId`. Plain reads and all writes stay synchronous. Needs an injection context;
 * afterwards the fields are untracked again.
 */
export function trackChatRunFields(host: ChatPageHost): void {
  const presentation = chatRunPresentation(host);
  const stream = projectOwner(presentation, (owner) => owner.values.chatStream, Object.is);
  const nonText = projectSource(presentation, {
    read: (owner) => owner.values,
    subscribe: (owner, notify) => owner.subscribeNonText(notify),
    equality: "revision",
  });
  for (const key of presentation.fields) {
    Object.defineProperty(host, key, {
      ...Object.getOwnPropertyDescriptor(host, key),
      get() {
        if (getActiveConsumer()) {
          (key === "chatStream" ? stream : nonText).read();
        }
        return Reflect.get(presentation.values, key);
      },
    });
  }
}
