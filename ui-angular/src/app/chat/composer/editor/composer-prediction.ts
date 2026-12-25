import { DestroyRef, effect, inject, signal, untracked, type Signal } from "@angular/core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";

export type ComposerPredictionSource = {
  gateway: Pick<ApplicationGateway, "subscribeEvents">;
  client: GatewayBrowserClient;
  sessionKey: string;
  sessionId: string | null;
  enabled: boolean;
  /** The composer is empty, visible and could send. */
  eligible: boolean;
  /** Nothing runs and nothing waits to be sent. */
  idle: boolean;
};

export interface ComposerPrediction {
  /** What the user may want to say next, for the empty composer. */
  readonly text: Signal<string | null>;
  dismiss(): void;
  /** The text, once, when it still belongs to what is on screen. */
  take(): string | null;
}

const sameScope = (
  left: ComposerPredictionSource | null,
  right: ComposerPredictionSource | null,
): boolean =>
  left?.gateway === right?.gateway &&
  left?.client === right?.client &&
  left?.sessionKey === right?.sessionKey &&
  left?.sessionId === right?.sessionId;

/**
 * Asks for a prediction after each answer of the assistant. Create it in an injection context.
 * Port of ui/src/pages/chat/components/chat-composer-prediction.ts.
 */
export function createComposerPrediction(
  read: () => ComposerPredictionSource | null,
): ComposerPrediction {
  const text = signal<string | null>(null);
  let source: ComposerPredictionSource | null = null;
  let unsubscribe: (() => void) | undefined;
  let request: AbortController | undefined;
  let pendingRunId: string | null = null;
  let lastRunId: string | null = null;
  const current = () => untracked(read);

  const cancelRequest = () => {
    pendingRunId = null;
    request?.abort();
    request = undefined;
  };
  const dismiss = () => {
    cancelRequest();
    text.set(null);
  };

  const predict = async (origin: ComposerPredictionSource, runId: string) => {
    const pending = new AbortController();
    request = pending;
    try {
      const result = await origin.client.request<{ text: string | null }>(
        "chat.predict",
        { sessionKey: origin.sessionKey, runId },
        { signal: pending.signal },
      );
      const now = current();
      if (
        request === pending &&
        !pending.signal.aborted &&
        sameScope(origin, now) &&
        now?.enabled &&
        now.eligible &&
        now.idle
      ) {
        text.set(result.text?.trim() || null);
      }
    } catch {
      // A prediction is an extra: without it the composer stays as it is.
    } finally {
      if (request === pending) {
        request = undefined;
      }
    }
  };

  const sync = (next: ComposerPredictionSource | null) => {
    const scopeChanged = !sameScope(next, source);
    const enabled = Boolean(next?.enabled && next.eligible);
    if (scopeChanged) {
      lastRunId = null;
    }
    if (scopeChanged || !enabled) {
      unsubscribe?.();
      unsubscribe = undefined;
      dismiss();
    }
    source = next;
    if (!next || !enabled) {
      return;
    }
    unsubscribe ??= next.gateway.subscribeEvents(receive);
    if (!next.idle) {
      if (untracked(text) !== null || request) {
        dismiss();
      }
    } else if (pendingRunId) {
      const runId = pendingRunId;
      pendingRunId = null;
      void predict(next, runId);
    }
  };

  const receive = ({ event, payload }: GatewayEventFrame) => {
    const now = current();
    if (
      !now?.enabled ||
      !now.eligible ||
      !isRecord(payload) ||
      typeof payload.sessionKey !== "string" ||
      !areUiSessionKeysEquivalent(now.sessionKey, payload.sessionKey)
    ) {
      return;
    }
    const { message, state, runId } = payload;
    if (event === "session.message" && isRecord(message) && message.role === "user") {
      dismiss();
      return;
    }
    if (event !== "chat") {
      return;
    }
    if (state !== "final") {
      dismiss();
      return;
    }
    if (typeof runId !== "string" || runId.startsWith("inject-") || runId === lastRunId) {
      return;
    }
    dismiss();
    lastRunId = runId;
    pendingRunId = runId;
    sync(now);
  };

  effect(() => {
    const next = read();
    untracked(() => sync(next));
  });
  inject(DestroyRef).onDestroy(() => {
    unsubscribe?.();
    dismiss();
  });

  return {
    text: text.asReadonly(),
    dismiss,
    take() {
      const now = current();
      const taken = untracked(text);
      dismiss();
      return now?.enabled && now.eligible && now.idle && sameScope(now, source) ? taken : null;
    },
  };
}
