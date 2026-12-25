/** Tests of ui/src modules, which specs import to run them against the substitutes. */
declare module "@ui/pages/chat/*.test.ts";

/** Fixtures of those tests. They have no generated declarations. */
declare module "@ui/pages/chat/talk/input.test-support.ts" {
  export type MockAudioProcessor = {
    onaudioprocess:
      | ((event: { inputBuffer: { getChannelData: (channel: number) => Float32Array } }) => void)
      | null;
  };
  export class MockDictationAudioContext {
    createScriptProcessor(): MockAudioProcessor;
  }
}

declare module "@ui/lib/sessions/session-capability.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
  import type { createSessionCapability, SessionCapability } from "@ui/lib/sessions/index.ts";
  type SessionGateway = Parameters<typeof createSessionCapability>[0];
  export function createGatewayHarness(client: GatewayBrowserClient): { gateway: SessionGateway };
  export function createTestSessionCapability(gateway: SessionGateway): SessionCapability;
  export function sessionsResult(rows: GatewaySessionRow[]): SessionsListResult;
}
