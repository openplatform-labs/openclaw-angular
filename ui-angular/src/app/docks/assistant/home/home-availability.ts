import { computed, inject, linkedSignal, resource, type Signal } from "@angular/core";
import {
  homeSessionRequiresConfirmation,
  resolveHomeSession,
} from "@ui/lib/sessions/home-session.ts";
import { resolveUiConfiguredMainKey } from "@ui/lib/sessions/session-key.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";

export type HomeAvailability =
  | { readonly status: "checking" }
  | { readonly status: "available" | "unavailable" }
  | { readonly status: "failed"; readonly error: unknown; readonly retrying: boolean };

/**
 * Whether this account may open the conversation. Accounts that do not see every session ask the
 * Gateway first, so that no chat opens on a session that is not theirs.
 */
export function createHomeAvailability(target: {
  sessionKey: Signal<string>;
  agentId: Signal<string>;
}): { readonly state: Signal<HomeAvailability>; retry(): void } {
  const snapshot = inject(GatewayService).snapshot;
  const connection = computed(() => ({ client: snapshot().client, hello: snapshot().hello }), {
    equal: (a, b) => a.client === b.client && a.hello === b.hello,
  });
  const question = computed(() =>
    homeSessionRequiresConfirmation(connection())
      ? { connection: connection(), sessionKey: target.sessionKey(), agentId: target.agentId() }
      : undefined,
  );
  const answer = resource({
    params: question,
    loader: ({ params: { connection: current, sessionKey, agentId } }) =>
      resolveHomeSession(current, {
        sessionKey,
        agentId,
        mainKey: resolveUiConfiguredMainKey({ hello: current.hello }),
      }),
  });
  const key = computed(() => JSON.stringify([target.sessionKey(), target.agentId()]));

  /** A new connection asks again. Until it knows, the conversation stays as it was. */
  const confirmed = linkedSignal<
    { key: string; status: string; value: boolean | undefined; error: unknown },
    { key: string; state: HomeAvailability }
  >({
    source: () => {
      const status = answer.status();
      return {
        key: key(),
        status,
        value: status === "resolved" ? answer.value() : undefined,
        error: answer.error(),
      };
    },
    computation: (source, previous) => {
      const known = previous?.value.key === source.key ? previous.value.state : undefined;
      const state = (): HomeAvailability => {
        if (source.value !== undefined) {
          return { status: source.value ? "available" : "unavailable" };
        }
        if (source.status === "error") {
          return { status: "failed", error: source.error, retrying: false };
        }
        return known?.status === "failed"
          ? { ...known, retrying: true }
          : (known ?? { status: "checking" });
      };
      return { key: source.key, state: state() };
    },
  });
  return {
    state: computed(() => (question() ? confirmed().state : { status: "available" })),
    retry: () => void answer.reload(),
  };
}
