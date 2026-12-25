import { computed, inject } from "@angular/core";
import { normalizeMainKey, parseAgentSessionKeyParts } from "@openclaw/session-url-contract";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { readSessionDefaults } from "@ui/lib/sessions/session-key.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";

/**
 * Titles for `session:<key>` targets, or the target itself while no title is known. Call it in
 * an injection context; the returned function is tracked.
 */
export function createCronSessionTargetLabel(): (target: string) => string {
  const { sessions } = inject(APPLICATION_RUNTIME);
  const gateway = inject(GatewayService);
  const revision = storeSignal(sessions, () => sessions.state);
  const byKey = computed(() => {
    const { result, resultCached } = revision();
    const rows =
      gateway.connected() && sessions.canonicalListReady && !resultCached
        ? result?.sessions
        : undefined;
    return new Map(rows?.map((row) => [row.key, row]));
  });
  return (target) => {
    if (!target.startsWith("session:")) {
      return target;
    }
    const key = target.slice("session:".length).trim();
    const scoped = parseAgentSessionKeyParts(key);
    const mainKey = readSessionDefaults(gateway.snapshot())?.mainKey;
    if (!scoped || scoped.rest === "main" || scoped.rest === normalizeMainKey(mainKey)) {
      return target;
    }
    const row = byKey().get(key);
    const titled = [row?.label, row?.displayName, row?.derivedTitle].some((value) => {
      const title = value?.trim();
      return title && title !== key;
    });
    return titled ? resolveSessionDisplayName(key, row) : target;
  };
}
