/** Fixtures of the ui/src tests that the specs of the Skill Workshop use. */
declare module "@ui/pages/skill-workshop/skill-workshop-page.test-support.ts" {
  import type { Mock } from "vitest";
  import type { ApplicationContext } from "@ui/app/context.ts";
  type RuntimeConfigStub = {
    state: {
      configSnapshot: { hash: string; sourceConfig: Record<string, unknown> } | null;
      configLoading: boolean;
      lastError: string | null;
    };
    ensureLoaded: Mock;
    ensureDisplayLoaded: Mock;
    refresh: Mock;
    patch: Mock;
    subscribe(): () => void;
  };
  export function createRuntimeConfigStub(options?: {
    sourceConfig?: Record<string, unknown>;
    patch?: Mock;
  }): RuntimeConfigStub;
  export function createContext(
    request: Mock,
    options?: {
      methods?: string[];
      scopes?: string[];
      runtimeConfig?: RuntimeConfigStub;
      search?: string;
      withoutPlugin?: boolean;
    },
  ): ApplicationContext;
}

declare module "@ui/lib/sessions/session-capability.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
  import type { createSessionCapability, SessionCapability } from "@ui/lib/sessions/index.ts";
  type WorkshopSessionGateway = Parameters<typeof createSessionCapability>[0];
  export function createGatewayHarness(
    client: GatewayBrowserClient,
    featureMethods?: string[],
    options?: { initial?: object },
  ): { gateway: WorkshopSessionGateway };
  export function createTestSessionCapability(
    gateway: WorkshopSessionGateway,
    selectedId?: string,
  ): SessionCapability;
  export function sessionsResult(rows: GatewaySessionRow[], ts?: number): SessionsListResult;
}
