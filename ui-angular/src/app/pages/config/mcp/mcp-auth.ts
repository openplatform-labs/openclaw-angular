import { computed, effect, untracked } from "@angular/core";
import type { McpAuthStatusResult } from "@openclaw/gateway-protocol";
import { resolveTimerTimeoutMs } from "@openclaw/normalization-core/number-coercion";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { createSettingsStatus } from "../../../core/adapters/settings-status";
import { createTimeout } from "../../../core/adapters/timers";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { storeSignal } from "../../../core/state/store-signal";

const GRANT_POLL_MS = 15_000;

/**
 * Which MCP servers the gateway has a saved sign-in for. It reads again when the gateway says that
 * an answer runs out, and now and then while there is a sign-in that someone may remove elsewhere.
 */
export function createMcpAuth({ runtimeConfig }: Pick<ApplicationContext, "runtimeConfig">) {
  const read = createSettingsStatus<McpAuthStatusResult>({
    method: "mcp.authStatus",
    access: hasOperatorReadAccess,
    configHash: "appliedConfigHash",
  });
  const needsApply = storeSignal(runtimeConfig, () => runtimeConfig.state.configNeedsApply);
  const expiry = createTimeout(() => void read.refresh());
  effect(() => {
    const recheckAfterMs = read.current() ? read.data()?.recheckAfterMs : undefined;
    untracked(() => {
      expiry.cancel();
      if (recheckAfterMs !== undefined) {
        expiry.schedule(resolveTimerTimeoutMs(recheckAfterMs, 1));
      }
    });
  });
  const grants = computed(() => {
    const status = read.data();
    return status && read.current() && !needsApply()
      ? new Map(status.servers.map(({ serverName, state }) => [serverName, state === "authorized"]))
      : undefined;
  });
  const pending = computed(() => read.status().pending);
  createVisiblePoll(
    GRANT_POLL_MS,
    () => {
      if (!untracked(pending)) void read.refresh();
    },
    { enabled: () => [...(grants()?.values() ?? [])].includes(true) },
  );
  return {
    pending,
    error: computed(() => read.status().error),
    /** Undefined while nothing is known about the server. */
    signedIn: (name: string): boolean | undefined => grants()?.get(name),
    refresh: () => void read.refresh(),
    retry: () => void read.load(),
  };
}
