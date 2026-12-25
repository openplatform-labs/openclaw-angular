import { signal } from "@angular/core";
import type { ModelAuthStatusResult } from "@ui/api/types.ts";

export type ProviderCapabilities = ModelAuthStatusResult["providerCapabilities"];

/** What one agent can set up under Models, for its providers that are not ready. */
export function createTalkSetup() {
  const capabilities = signal<ProviderCapabilities>(undefined);
  const failed = signal(false);
  const retrying = signal(false);
  let owner: string | undefined;

  return {
    capabilities: capabilities.asReadonly(),
    failed: failed.asReadonly(),
    /** Someone asked again, and there is no answer yet. */
    retrying: retrying.asReadonly(),
    owner: () => owner,
    /** Another agent, or the same one again: nothing is known yet. */
    begin(agentId: string | undefined, retry: boolean): void {
      owner = agentId;
      capabilities.set(undefined);
      failed.set(!agentId);
      retrying.set(retry && Boolean(agentId));
    },
    /** A failed read keeps what an earlier one found. */
    publish(result: ProviderCapabilities): void {
      if (result) capabilities.set(result);
      failed.set(!capabilities());
      retrying.set(false);
    },
    clear(): void {
      owner = undefined;
      capabilities.set(undefined);
      retrying.set(false);
    },
  };
}

export type TalkSetup = ReturnType<typeof createTalkSetup>;
